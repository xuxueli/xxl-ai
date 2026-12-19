package com.xxl.ai.api.business.harness.loop;

import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Range;
import org.springframework.data.redis.connection.RedisStreamCommands;
import org.springframework.data.redis.connection.stream.Consumer;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.PendingMessages;
import org.springframework.data.redis.connection.stream.ReadOffset;
import org.springframework.data.redis.connection.stream.RecordId;
import org.springframework.data.redis.connection.stream.StreamOffset;
import org.springframework.data.redis.connection.stream.StreamReadOptions;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;

/**
 * 对话任务队列工具（harness 运行时）
 *  - 通过 Redis Stream 实现分布式任务队列，支持多消费者竞争消费；
 *  - 只负责「新增任务 → 任务队列 → 消费者」的搬运；
 *  - 任务生成与终态回填由 ChatTool 编排；
 *
 * <pre>
 *     1.addTask() 投递任务；
 *      - XADD 写入任务队列：
 *          - key = xxl:ai:chat:tasks
 *          - value = {msgId, agentId, sessionId, content}
 *     2.consumeTask() 消费任务；
 *      - 先 XCLAIM 认领超时任务：
 *          - XCLAIM 认领任务：
 *              - key = xxl:ai:chat:tasks
 *              - group = default-group
 *              - consumer = {consumer}
 *              - minIdle = {reclaimIdle}
 *          - 处理逻辑：【超时检测】
 *              - 作用：避免 worker 宕机导致的 PEL / Pending Entries List 消息永远不被消费；
 *              - 超时：过期 > STALE_GENERATION_MILLIS + 1min 且无活动心跳（在途长任务持续有心跳，不认领）；
 *      - 再 XREAD GROUP 阻塞拉取新任务，交给 handler 处理；
 *          - XREAD GROUP 拉取任务：
 *              - key = xxl:ai:chat:tasks
 *              - group = default-group
 *              - consumer = {consumer}
 *           - 处理逻辑：handler 处理任务：
 *     3.ackTask() 确认任务已处理；
 *      - XACK 确认任务：
 *          - key = xxl:ai:chat:tasks
 *          - group = default-group
 *          - recordId = {recordId}
 * </pre>
 *
 * @author xxl-ai 2026-12-12
 */
@Component
public class ChatTaskQueueTool {

    private static final Logger logger = LoggerFactory.getLogger(ChatTaskQueueTool.class);

    /** 任务队列：stream key */
    private static final String AI_CHAT_TASK_TOPIC = "xxl:ai:chat:tasks";
    /** 任务队列：消费组 group */
    private static final String AI_CHAT_TASK_CONSUME_GROUP = "default-group";
    /** 任务队列最大长度（近似裁剪） */
    private static final long TASK_STREAM_MAXLEN = 5000;
    /** XREAD 阻塞窗口(ms)：空闲轮询/心跳间隔，须小于 spring.data.redis.timeout */
    private static final long READ_BLOCK_MILLIS = 5000;
    /** 超时任务认领间隔（毫秒） */
    private static final long RECLAIM_INTERVAL_MILLIS = 60_000;
    /** 未 ACK 任务认领空闲阈值：基于生成超时阈值 + 60s；仅认领无活动心跳的失联任务，避免误抢在途长任务 */
    private static final Duration RECLAIM_IDLE = Duration.ofMillis(ChatAliveTool.STALE_GENERATION_MILLIS + 60_000);

    @Resource
    private StringRedisTemplate stringRedisTemplate;
    @Resource
    private ChatAliveTool chatAliveTool;

    /**
     * 初始化任务消费组（幂等）：createGroup 自带 MKSTREAM，流缺失时自动建流；组已存在时以 BUSYGROUP 收敛
     */
    public void initGroup() {
        try {
            stringRedisTemplate.opsForStream().createGroup(
                    AI_CHAT_TASK_TOPIC,
                    ReadOffset.from("0"),
                    AI_CHAT_TASK_CONSUME_GROUP
            );
        } catch (Exception e) {
            // BUSYGROUP：消费组已存在，正常（Spring 包装后该标识可能仅在 cause 链中）
            if (!isBusyGroup(e)) {
                logger.warn("Chat 任务消费组初始化失败, err={}", e.getMessage());
            }
        }
    }

    /**
     * 投递生成任务：XADD 任务队列
     *
     * @param msgId 助手消息主键（结果流标识）
     * @param agentId Agent 主键
     * @param sessionId 会话主键
     * @param content 消息内容
     */
    public void addTask(long msgId, long agentId, long sessionId, String content) {
        stringRedisTemplate.opsForStream().add(
                StreamRecords.mapBacked(Map.of(
                                "msgId", String.valueOf(msgId),
                                "agentId", String.valueOf(agentId),
                                "sessionId", String.valueOf(sessionId),
                                "content", content))
                        .withStreamKey(AI_CHAT_TASK_TOPIC),
                RedisStreamCommands.XAddOptions
                        .trim(RedisStreamCommands.TrimOptions.maxLen(TASK_STREAM_MAXLEN).approximate())
        );
    }

    /**
     * 消费循环：周期认领超时任务 + 阻塞拉取新任务，交给 handler 处理；异常自愈后继续消费
     *
     * @param consumer 消费者名（实例标识 + 序号），统一消费组下
     * @param running 运行标记，false 时退出循环
     * @param handler 单条任务处理器
     */
    public void consumeTask(String consumer,
                            BooleanSupplier running,
                            java.util.function.Consumer<MapRecord<String, Object, Object>> handler) {
        long lastReclaim = 0L;
        while (running.getAsBoolean()) {
            // 1、清除线程中断状态（上一轮任务终止可能留下中断标志）
            Thread.interrupted();

            // 2、先认领超时任务，再阻塞拉取新任务
            try {
                // 2.1、认领超时任务：避免 worker 宕机导致的 PEL 消息永远不被消费
                long now = System.currentTimeMillis();
                if (now - lastReclaim >= RECLAIM_INTERVAL_MILLIS) {
                    lastReclaim = now;
                    for (MapRecord<String, Object, Object> record : reclaimTasks(consumer, RECLAIM_IDLE)) {
                        handler.accept(record);
                    }
                }

                // 2.2、阻塞拉取新任务：同组竞争消费
                List<MapRecord<String, Object, Object>> records = pollTasks(consumer);
                if (records != null) {
                    for (MapRecord<String, Object, Object> record : records) {
                        handler.accept(record);
                    }
                }
            } catch (Throwable e) {
                // 3、消费异常自愈：Redis 数据被清空（flush/重启/误删）导致任务流与消费组丢失时自动重建，其余异常仅记录
                try {
                    if (Boolean.FALSE.equals(stringRedisTemplate.hasKey(AI_CHAT_TASK_TOPIC))) {
                        logger.warn("Chat 任务流/消费组缺失，自动重建消费组...");
                        initGroup();
                    } else {
                        logger.warn("Chat worker 消费异常, consumer={}, err={}", consumer, e.getMessage());
                    }
                } catch (Throwable selfHealError) {
                    logger.warn("Chat worker 自愈失败, consumer={}, err={}", consumer, selfHealError.getMessage());
                }

                // 退避 1s，避免异常循环刷日志
                sleepQuietly(1000);
            }
        }
    }

    /**
     * 确认任务已处理：XACK，使其从消费组 PEL 中移除
     */
    public void ackTask(RecordId recordId) {
        stringRedisTemplate.opsForStream().acknowledge(
                AI_CHAT_TASK_TOPIC,
                AI_CHAT_TASK_CONSUME_GROUP,
                recordId
        );
    }

    /**
     * 拉取未确认任务：XREAD GROUP，同组竞争消费，阻塞拉取 1 条
     *
     * @param consumer 消费者名（实例标识 + 序号），统一消费组下
     */
    private List<MapRecord<String, Object, Object>> pollTasks(String consumer) {
        return stringRedisTemplate.opsForStream().read(
                Consumer.from(AI_CHAT_TASK_CONSUME_GROUP, consumer),
                StreamReadOptions
                        .empty()
                        .count(1)
                        .block(Duration.ofMillis(READ_BLOCK_MILLIS)),
                StreamOffset.create(AI_CHAT_TASK_TOPIC, ReadOffset.lastConsumed()));
    }

    /**
     * 认领长时间未确认的任务：先把 PEL 中超过 idle 阈值且超时的消息 XCLAIM 到当前消费者
     */
    private List<MapRecord<String, Object, Object>> reclaimTasks(String consumer, Duration minIdle) {
        try {
            // 查询消费组 PEL 中所有未确认的消息，按 idle 时间过滤出超时的消息
            PendingMessages pending = stringRedisTemplate.opsForStream().pending(
                    AI_CHAT_TASK_TOPIC,
                    AI_CHAT_TASK_CONSUME_GROUP,
                    Range.unbounded(),
                    100,
                    minIdle
            );
            if (pending == null || pending.isEmpty()) {
                return Collections.emptyList();
            }

            // 过滤候选：仍有活动心跳的任务为在途长任务，不认领；仅保留失联任务
            List<RecordId> claimableIds = new ArrayList<>();
            for (int i = 0; i < pending.size(); i++) {
                RecordId id = pending.get(i).getId();
                List<MapRecord<String, Object, Object>> records = stringRedisTemplate.opsForStream()
                        .range(AI_CHAT_TASK_TOPIC, Range.closed(id.getValue(), id.getValue()));
                if (records == null || records.isEmpty()) {
                    continue;
                }
                long msgId = parseLong(records.get(0).getValue().get("msgId"));
                if (msgId > 0 && !chatAliveTool.isAlive(msgId)) {
                    claimableIds.add(id);
                }
            }
            if (claimableIds.isEmpty()) {
                return Collections.emptyList();
            }

            // XCLAIM 批量认领：将这些超时的失联任务从其他消费者的 PEL 中转移到当前消费者
            return stringRedisTemplate.opsForStream().claim(AI_CHAT_TASK_TOPIC, AI_CHAT_TASK_CONSUME_GROUP, consumer, minIdle,
                    claimableIds.toArray(new RecordId[0]));
        } catch (Exception e) {
            logger.warn("Chat 任务认领失败, err={}", e.getMessage());
            return Collections.emptyList();
        }
    }

    /**
     * 安全解析 long：空值或非数字返回 0
     */
    private static long parseLong(Object value) {
        try {
            return Long.parseLong(String.valueOf(value));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * 判断异常链是否来自「消费组已存在」（BUSYGROUP）
     */
    private static boolean isBusyGroup(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (String.valueOf(t.getMessage()).contains("BUSYGROUP")) {
                return true;
            }
        }
        return false;
    }

    /**
     * 静默休眠（异常退避用），保留中断标志以便线程可被优雅停止
     */
    private void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

}
