package com.xxl.ai.api.business.harness.loop;

import com.google.gson.Gson;
import com.xxl.ai.api.business.harness.session.SessionTool;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.ReadOffset;
import org.springframework.data.redis.connection.stream.StreamOffset;
import org.springframework.data.redis.connection.stream.StreamReadOptions;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 对话 SSE 消息队列工具（harness 运行时）：
 *  - 通过 Redis Stream 实现分布式消息队列，支持多消费者竞争消费；
 *  - 只负责「新增消息 → 消息队列 → SSE 转发」
 *  - 消息生成与终态回填由 ChatTool 编排；
 *
 * <pre>
 *     1.writeMessage() 发送消息；
 *      - XADD 写入结果流：
 *          - Redis Stream 写入结果流条目（XADD）：
 *              - key = xxl:ai:chat:result:{msgId}
 *              - value = {type, data}，type 为事件类型，data 为事件数据（JSON 字符串）
 *          - TTL处理：
 *              - 终态（done/error）写入时：直接设置 TTL 并清理续期记录；
 *              - 非终态条目写入时：按半 TTL 续期（避免频繁续期），保证断线/刷新可续传时间窗
 *     2.monitorMessage() 监控消息：
 *      - 转发线程注册：
 *          - 立即释放Tomcat线程，避免阻塞；
 *          - 新建 SseEmitter 并绑定转发线程，转发线程负责具体的 消息队列读取与 SSE 转发；
 *      - SSE 处理处理：
 *          - SSE 连接回调注册：连接完成/超时/异常时置取消标志，终止转发循环
 *          - 下发结果流标识事件：客户端可据此订阅后续事件，或在断线/刷新后续传
 *      - 超时/终止检测：【超时检测】
 *          - processIfFinished：已终态或超时（超过 STALE_GENERATION_MILLIS 且无活动心跳），直接补发终态并结束，前端以 DB 为准渲染
 *      - 循环读取结果流并转发 SSE：
 *          - Redis Stream 阻塞拉取结果流条目（XREAD）：
 *              - key = xxl:ai:chat:result:{msgId}，fromId = 上次接收的事件 ID
 *          - 处理逻辑：
 *              - 无新条目时发送空闲心跳，防止网关/浏览器因长时间无数据断开
 *              - Redis 抖动容错：连续失败达阈值才中断，客户端可再续传
 *              - 转发结果流条目为 SSE 事件，终态事件（done/error）即结束转发
 * </pre>
 *
 * @author xxl-ai 2026-12-12
 */
@Component
public class ChatSseMessageQueueTool {

    private static final Logger logger = LoggerFactory.getLogger(ChatSseMessageQueueTool.class);

    private static final Gson GSON = new Gson();

    /** 任务结果：stream key 前缀（+ msgId） */
    private static final String AI_CHAT_TASK_RESULT = "xxl:ai:chat:result:";
    /** XREAD 阻塞窗口(ms)：空闲轮询/心跳间隔，须小于 spring.data.redis.timeout */
    private static final long READ_BLOCK_MILLIS = 5000;
    /** 单次批量读取条数 */
    private static final long READ_BATCH_SIZE = 50;

    @Resource
    private StringRedisTemplate stringRedisTemplate;
    @Resource
    private ChatAliveTool chatAliveTool;
    @Resource
    private SessionMapper sessionMapper;
    @Resource
    private SessionMessageMapper sessionMessageMapper;
    @Resource
    private SessionTool sessionTool;

    /** 单次生成/单连接最长时长（毫秒） */
    @Value("${xxl-ai.chat.stream.timeout}")
    private long streamTimeout;
    /** 结果流保留时长（秒），即断线/刷新可续传时间窗 */
    @Value("${xxl-ai.chat.stream.ttl}")
    private long resultTtlSeconds;
    /** 单节点 SSE 最大并发连接数 */
    @Value("${xxl-ai.chat.sse.max}")
    private int sseMax;

    /** 结果流 TTL 上次续期时刻（msgId → 毫秒），用于 EXPIRE 节流 */
    private final Map<Long, Long> resultExpireAt = new ConcurrentHashMap<>();

    /** SSE 转发线程池（单个转发阻塞于 XREAD 直到流结束，故用有界池控制并发） */
    private ThreadPoolTaskExecutor sseExecutor;

    /**
     * 建 SSE 转发线程池
     *
     * 队列容量必须为 0（SynchronousQueue）：否则 ThreadPoolExecutor 在队列未满前不会扩到 maxPoolSize，
     * 「最大并发」会被 corePoolSize 压制；转发任务是长连接，排队连接同样是不可接受的资源占用。
     */
    public void startup() {
        sseExecutor = new ThreadPoolTaskExecutor();
        sseExecutor.setCorePoolSize(Math.max(1, sseMax / 8));
        sseExecutor.setMaxPoolSize(sseMax);
        sseExecutor.setQueueCapacity(0);
        sseExecutor.setThreadNamePrefix("chat-sse-");
        sseExecutor.initialize();
    }

    /**
     * 关 SSE 转发线程池
     */
    public void shutdown() {
        if (sseExecutor != null) {
            sseExecutor.shutdown();
        }
    }

    /**
     * 写入结果流条目：XADD 写入结果流
     *
     * 处理逻辑：
     *  - 终态（done/error）写入时：直接设置 TTL 并清理续期记录与活动心跳；
     *  - 非终态条目写入时：按半 TTL 续期（避免频繁续期），并续期活动心跳
     *
     * @param msgId 助手消息主键（结果流标识）
     * @param type 事件类型（ChatEventEnum）
     * @param data 事件数据（JSON 字符串）
     */
    public void writeMessage(long msgId, String type, String data) {
        /*
         * 用户终止会打断生成线程：回调写结果流时若线程仍带中断标记，Lettuce 会抛
         * RedisSystemException（Redis command interrupted），进而掩盖终止流程并触发
         * Spring AI 聚合异常日志。此处临时清除中断标记写 Redis，完成后恢复；
         * 若写入过程中被终止中断，则跳过该条中间事件，终态由 ChatTool 清理后补发。
         */
        boolean interrupted = Thread.interrupted();
        try {
            writeMessageInternal(msgId, type, data);
        } catch (RuntimeException e) {
            /* 写前已中断或写中被中断：跳过本条中间事件，终态由 ChatTool 清理后补发 */
            if (!interrupted && !Thread.currentThread().isInterrupted()) {
                throw e;
            }
            logger.debug("生成线程已中断，跳过结果流事件写入, msgId={}, type={}", msgId, type);
        } finally {
            if (interrupted) {
                Thread.currentThread().interrupt();
            }
        }
    }

    /**
     * 写入结果流条目（XADD + TTL 续期 + 活动心跳）
     */
    private void writeMessageInternal(long msgId, String type, String data) {

        // 1、写入结果流
        String key = buildResultKey(msgId);
        stringRedisTemplate.opsForStream().add(StreamRecords
                .mapBacked(Map.of(
                        "type", type,
                        "data", data == null ? "" : data
                ))
                .withStreamKey(key));

        // 2、完整终态（done/error）写入时：直接设置 TTL 并清理续期记录与活动心跳；
        long now = System.currentTimeMillis();
        if (ChatEventEnum.DONE.getCode().equals(type) || ChatEventEnum.ERROR.getCode().equals(type)) {
            stringRedisTemplate.expire(key, Duration.ofSeconds(resultTtlSeconds));
            resultExpireAt.remove(msgId);
            chatAliveTool.clearAlive(msgId);
            return;
        }

        // 3、非终态条目写入时：按半 TTL 续期（避免频繁续期），保证断线/刷新可续传时间窗；同步续期活动心跳
        Long last = resultExpireAt.get(msgId);
        if (last == null || now - last >= resultTtlSeconds * 1000 / 2) {
            stringRedisTemplate.expire(key, Duration.ofSeconds(resultTtlSeconds));
            resultExpireAt.put(msgId, now);
        }
        chatAliveTool.touchAlive(msgId);
    }

    /**
     * 监控结果流条目：XREAD 阻塞拉取结果流条目并转发为 SSE，终态事件（done/error）即结束
     *
     * @param msgId 助手消息主键（结果流标识）
     * @param lastEventId 上次接收到的事件 ID，用于续传
     */
    public SseEmitter monitorMessage(long msgId, String lastEventId) {
        SseEmitter emitter = new SseEmitter(streamTimeout);
        try {
            sseExecutor.execute(() -> {
                try {
                    monitorMessage(emitter, msgId, lastEventId);
                    emitter.complete();
                } catch (Exception e) {
                    logger.warn("对话流转发异常, msgId={}, err={}", msgId, e.getMessage());
                    sendError(emitter, e.getMessage());
                }
            });
        } catch (TaskRejectedException e) {
            logger.warn("对话转发并发已满, err={}", e.getMessage());
            sendError(emitter, I18nUtil.getString("chat_busy"));
        }
        return emitter;
    }

    /**
     * SSE 转发循环：XREAD 阻塞拉取结果流条目并转发为 SSE，终态事件（done/error）即结束
     *
     * 处理逻辑：
     *  - 注册 SSE 连接回调：连接完成/超时/异常时置取消标志，终止转发循环
     *  - 下发结果流标识事件：客户端可据此订阅后续事件，或在断线/刷新后续传
     *  - 循环读取结果流并转发 SSE：XREAD 阻塞拉取结果流条目，无新条目时发送空闲心跳，终态事件（done/error）即结束
     *
     * @param emitter SSE 连接
     * @param msgId 助手消息主键（结果流标识）
     * @param lastEventId 上次接收到的事件 ID，用于续传
     */
    private void monitorMessage(SseEmitter emitter, long msgId, String lastEventId) {

        // 1、注册 SSE 连接回调：连接完成/超时/异常时置取消标志，终止转发循环
        AtomicBoolean cancelled = new AtomicBoolean(false);
        emitter.onCompletion(() -> cancelled.set(true));
        emitter.onTimeout(() -> cancelled.set(true));
        emitter.onError(e -> cancelled.set(true));

        // 2、参数初始化：续传起点、连续异常计数
        String fromId = (lastEventId == null || lastEventId.isBlank()) ? "0" : lastEventId;
        int errorCount = 0;

        // 3、下发结果流标识事件：客户端可据此订阅后续事件，或在断线/刷新后续传
        sendEvent(emitter, ChatEventEnum.STREAM.getCode(), String.valueOf(msgId), null, cancelled);

        // 3.1、情况为 「已终态或超时」：直接补发终态并结束，前端以 DB 为准渲染
        if (processIfFinished(emitter, msgId, cancelled)) {
            return;
        }

        // 3.2、情况为 「运行中且未超时」：补发会话状态事件，避免客户端断线/刷新后无法获取会话状态
        String initialSessionData = sessionDataByMessage(msgId);
        if (initialSessionData != null) {
            sendEvent(emitter, ChatEventEnum.SESSION.getCode(), initialSessionData, null, cancelled);
        }

        // 4、循环读取结果流并转发 SSE
        while (!cancelled.get()) {
            // 4.1、阻塞拉取结果流条目（XREAD），异常时连续失败达阈值才中断，客户端可再续传
            List<MapRecord<String, Object, Object>> records;
            try {
                records = readMessageFromStream(msgId, fromId);
            } catch (Exception e) {
                // Redis 抖动容错：连续失败达阈值才中断，客户端可再续传
                errorCount++;
                logger.warn("对话流读取异常, msgId={}, err={}", msgId, e.getMessage());
                if (errorCount >= 3) {
                    break;
                }
                sleepQuietly(500);
                continue;
            }
            errorCount = 0;

            // 4.2、无新条目时发送空闲心跳；已终态/超时则补发终态结束（结果流过期/丢失兜底）
            if (records == null || records.isEmpty()) {
                if (processIfFinished(emitter, msgId, cancelled)) {
                    return;
                }
                sendEvent(emitter, ChatEventEnum.PING.getCode(), "ping", null, cancelled);
                continue;
            }

            // 4.3、转发结果流条目为 SSE 事件，终态事件（done/error）即结束转发
            for (MapRecord<String, Object, Object> record : records) {
                fromId = record.getId().getValue();
                String type = str(record.getValue().get("type"));
                String data = str(record.getValue().get("data"));
                logger.debug("sendEvent: msgId=" + msgId + ", type=" + type + ", data=" + data);
                sendEvent(emitter, type, data, fromId, cancelled);

                // 4.4、终态事件（done/error）即结束转发
                if (ChatEventEnum.DONE.getCode().equals(type) || ChatEventEnum.ERROR.getCode().equals(type)) {
                    return;
                }
            }
        }
    }

    /**
     * 查询结果流条目：XREAD 从结果流按 {@code fromId} 之后阻塞读取条目
     */
    private List<MapRecord<String, Object, Object>> readMessageFromStream(long msgId, String fromId) {
        String startId = (fromId == null || fromId.isBlank()) ? "0" : fromId;
        return stringRedisTemplate.opsForStream().read(
                StreamReadOptions.empty()
                        .count(READ_BATCH_SIZE)
                        .block(Duration.ofMillis(READ_BLOCK_MILLIS)),
                StreamOffset.create(
                        buildResultKey(msgId),
                        ReadOffset.from(startId))
        );
    }

    /**
     * 错误连接：下发 error 终态并结束
     */
    public SseEmitter errorMessage(String message) {
        SseEmitter emitter = new SseEmitter(streamTimeout);
        sendError(emitter, message);
        return emitter;
    }

    /**
     * 会话状态事件数据（按会话ID）
     */
    public String sessionData(long sessionId) {
        Session session = sessionMapper.load(sessionId);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("sessionId", sessionId);
        data.put("status", session == null ? SessionStatusEnum.IDLE.getCode() : session.getStatus());
        return GSON.toJson(data);
    }

    /**
     * 会话状态事件数据（按消息ID反查会话）
     */
    private String sessionDataByMessage(long msgId) {
        SessionMessage message = sessionMessageMapper.load(msgId);
        return message == null ? null : sessionData(message.getSessionId());
    }

    /**
     * 下发错误事件：（{@code error} 终态）并结束 SSE 连接；发送失败忽略
     */
    private void sendError(SseEmitter emitter, String msg) {
        try {
            String text = msg == null ? I18nUtil.getString("chat_error_generic") : msg;
            emitter.send(SseEmitter.event().name(ChatEventEnum.ERROR.getCode()).data(text));
        } catch (Exception ignored) {
        }
        emitter.complete();
    }

    /**
     * 发送单个 SSE 事件：发送异常说明客户端已断开，置取消标志以终止转发循环
     */
    private void sendEvent(SseEmitter emitter, String event, String data, String id, AtomicBoolean cancelled) {
        if (cancelled.get()) {
            return;
        }
        try {
            SseEmitter.SseEventBuilder builder = SseEmitter.event().name(event).data(data);
            if (id != null && !id.isBlank()) {
                builder.id(id);
            }
            emitter.send(builder);
        } catch (Exception e) {
            cancelled.set(true);
        }
    }

    /**
     * 终态/超时判定与收尾：DB 已终态或运行超时，则补发 session 并下发终态（done / error）后返回 true
     *
     * @param emitter    SSE 连接
     * @param msgId      助手消息主键
     * @param cancelled  连接取消标志
     * @return 是否已收尾（true 表示调用方应结束转发）
     */
    boolean processIfFinished(SseEmitter emitter, long msgId, AtomicBoolean cancelled) {
        SessionMessage msg = sessionMessageMapper.load(msgId);
        // 1、已终态或超时（结果流可能已过期/丢失）：补发会话状态与 done，前端回读 DB 渲染
        if (msg == null || !SessionMessageStatusEnum.RUNNING.getCode().equals(msg.getStatus())) {
            // 已终态或超时：直接补发终态并结束，前端以 DB 为准渲染
            sendEvent(emitter, ChatEventEnum.SESSION.getCode(), sessionDataByMessage(msgId), null, cancelled);
            sendEvent(emitter, ChatEventEnum.DONE.getCode(), "", null, cancelled);
            return true;
        }
        // 2、超时未收尾：超过阈值且无活动心跳（worker 已失联）才置消息失败，运行中长任务由心跳持续续期
        if (isStale(msg, System.currentTimeMillis()) && !chatAliveTool.isAlive(msgId)) {
            if (timeoutProcess(msg)) {
                sendEvent(emitter, ChatEventEnum.SESSION.getCode(), sessionDataByMessage(msgId), null, cancelled);
                sendEvent(emitter, ChatEventEnum.ERROR.getCode(), I18nUtil.getString("chat_timeout_resend"), null, cancelled);
                return true;
            }
        }
        return false;
    }

    /**
     * 判定运行中消息是否超过生成超时阈值
     *
     * 优先使用应用侧写入的 startedAt（经同一 JDBC serverTimezone 往返，与 JVM 同源时钟，
     * 避免 MySQL 服务端时区与 JDBC serverTimezone 不一致导致 addTime(NOW()) 产生时差误判），
     * 历史记录缺失 startedAt 时回退 addTime。
     */
    boolean isStale(SessionMessage msg, long nowMillis) {
        if (msg == null) {
            return false;
        }
        Date anchor = msg.getStartedAt() != null ? msg.getStartedAt() : msg.getAddTime();
        return anchor != null && nowMillis - anchor.getTime() >= ChatAliveTool.STALE_GENERATION_MILLIS;
    }

    /**
     * 生成超时收尾：消息置为 error、写入超时提示事件，会话置为 failed
     */
    private boolean timeoutProcess(SessionMessage msg) {
        try {
            long msgId = msg.getId();
            long sessionId = msg.getSessionId();
            String notice = I18nUtil.getString("chat_timeout_notice");
            sessionTool.finishEventsByMessageIds(List.of(msgId), SessionEventStatusEnum.ABORTED.getCode());
            long eventId = sessionTool.appendErrorEvent(sessionId, msgId, 0, notice);
            sessionTool.applySessionWatermark(sessionId, eventId);
            sessionTool.saveMessage(msgId, msg.getContent(), notice, SessionMessageStatusEnum.ERROR.getCode(), new Date());
            sessionTool.finishSession(sessionId, SessionStatusEnum.FAILED);
            logger.warn("生成超时收尾, msgId={}, sessionId={}", msgId, sessionId);
            return true;
        } catch (Exception e) {
            // 兜底收尾失败不应阻断正常发送/续传
            logger.warn("生成超时收尾失败, msgId={}, err={}", msg.getId(), e.getMessage());
            return false;
        }
    }

    /**
     * 构建结果流 key：xxl:ai:chat:result:{msgId}
     */
    private String buildResultKey(long msgId) {
        return AI_CHAT_TASK_RESULT + msgId;
    }

    /**
     * null 安全字符串转换
     */
    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    /**
     * 静默休眠（Redis 抖动退避用），保留中断标志以便线程可被优雅停止
     */
    private void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

}
