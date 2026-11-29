package com.xxl.ai.api.business.harness.loop;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.harness.content.ContentTool;
import com.xxl.ai.api.business.harness.model.LlmChatTool;
import com.xxl.ai.api.business.harness.runtime.RuntimeToolFactory;
import com.xxl.ai.api.business.harness.runtime.SkillShellTracker;
import com.xxl.ai.api.business.harness.session.SessionResultTool;
import com.xxl.ai.api.business.harness.tool.ToolAssemblyTool;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.business.session.constant.SessionMsgStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMsgMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMsg;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.ai.api.business.supplier.service.SupplierService;
import com.xxl.tool.id.UUIDTool;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.context.annotation.Lazy;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.data.domain.Range;
import org.springframework.data.redis.connection.RedisStreamCommands;
import org.springframework.data.redis.connection.stream.*;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.lang.reflect.Type;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 对话流工具（harness 运行时）：对话流的「发送/续传入口 + 生成 worker + 结果流 + SSE 转发」一体
 *
 * 【完整会话流程】
 * 1、发送（请求侧，业务 ChatService 调用）：
 *    {@link #submit} 投递任务（XADD 任务队列）→ {@link #open} 打开 SSE 连接；
 * 2、生成（worker 侧，{@link #start} 拉起的消费线程）：
 *    {@link #consumeLoop} → {@link #handleTask} → {@link #llmChat}（Agent 校验/装配 → LlmChatTool 流式）；
 *    增量经回调 → {@link #appendResult} 写结果流；结束 → {@link SessionResultTool#save} 回填消息 + {@link #ackTask} 确认；
 * 3、下发与续传（连接侧）：
 *    {@link #streamResult} 从结果流 XREAD 转发为 SSE；携带 lastEventId 时从断点之后重放，不重新生成。
 *
 * 【组件协作】
 *   业务：ChatService（会话校验）；
 *   harness 兄弟工具：ContentTool（历史/系统指令/RAG）、ToolAssemblyTool（工具装配）、
 *   LlmChatTool（模型执行）、SessionResultTool（消息回填）；
 *   存储：Redis 任务队列 xxl:ai:chat:tasks + 结果流 xxl:ai:chat:result:{msgId}。
 *
 * 【关键约定】
 *   助手消息主键 msgId 同时作为结果流标识；生成与连接解耦，任意节点可转发/续传，worker 可独立扩容。
 *
 *
 * 【数据流】
 *  <code>
 *      1、提交任务：user -> [add] task-queue（会话任务队列）；
 *      2、消费任务：worker-thread -> [pull] task-queue
 *                                        -> handleTask (LLM chat) -> [add] result-queue（会话结果队列）；
 *      3、转发结果：user -> [monitor] sse
 *                      -> sse-thread-pool -> [pull] result-queue -> [send] sse（转发）
 *  </code>
 * @author xxl-ai 2026-09-19
 */
@Component
public class ChatStreamTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ChatStreamTool.class);

    private static final Gson GSON = new Gson();
    /** 执行过程片段 JSON 反序列化类型 */
    private static final Type PART_LIST_TYPE = new TypeToken<List<Map<String, Object>>>() {
    }.getType();

    /** 事件名：结果流标识（连接建立即下发） */
    public static final String EVENT_STREAM = "stream";
    /** 事件名：思考过程增量 */
    public static final String EVENT_THINKING = "thinking";
    /** 事件名：回复内容增量 */
    public static final String EVENT_MESSAGE = "message";
    /** 事件名：工具调用轨迹（JSON：id/name/status/args/result/durationMs） */
    public static final String EVENT_TOOL = "tool";
    /** 事件名：空闲心跳 */
    public static final String EVENT_PING = "ping";
    /** 事件名：终态（生成结束，内容为空） */
    public static final String EVENT_DONE = "done";
    /** 事件名：终态（生成失败，data 为错误提示） */
    public static final String EVENT_ERROR = "error";

    /** 任务队列：stream key */
    private static final String AI_CHAT_TASK_TOPIC = "xxl:ai:chat:tasks";
    /** 任务队列：消费组 group */
    private static final String AI_CHAT_TASK_CONSUME_GROUP = "default-group";
    /** 任务结果：stream key 前缀（+ msgId） */
    private static final String AI_CHAT_TASK_RESULT = "xxl:ai:chat:result:";

    /** 数据快照最小间隔（毫秒）：文本流式期间节流回写，兼顾恢复能力与写库压力 */
    private static final long SNAPSHOT_INTERVAL_MILLIS = 3000;
    /** 生成超时阈值（毫秒）：超过仍无终态视为 worker 异常/队列丢失，结算为失败避免永远运行中 */
    private static final long STALE_GENERATION_MILLIS = 30 * 60 * 1000L;

    /** 任务队列最大长度（近似裁剪） */
    private static final long TASK_STREAM_MAXLEN = 5000;
    /** XREAD 阻塞窗口(ms)：空闲轮询/心跳间隔，须小于 spring.data.redis.timeout */
    private static final long READ_BLOCK_MILLIS = 5000;
    /** 单次批量读取条数 */
    private static final long READ_BATCH_SIZE = 50;
    /** 超时任务认领间隔（毫秒） */
    private static final long RECLAIM_INTERVAL_MILLIS = 60_000;

    @Resource
    private StringRedisTemplate stringRedisTemplate;
    /** 会话校验单一来源；与 ChatServiceImpl 互相依赖，用 @Lazy 打破（生成器仍随容器启动托管线程） */
    @Lazy
    @Resource
    private ChatService chatService;
    @Resource
    private SessionMapper sessionMapper;
    @Resource
    private SessionMsgMapper sessionMsgMapper;
    @Resource
    private SupplierService supplierService;
    @Resource
    private LlmChatTool llmChatTool;
    @Resource
    private ContentTool contentTool;
    @Resource
    private ToolAssemblyTool toolAssemblyTool;
    @Resource
    private RuntimeToolFactory runtimeToolFactory;
    @Resource
    private SessionResultTool sessionResultTool;

    /** worker 线程数（单节点并发生成数） */
    @Value("${xxl-ai.chat.worker.count}")
    private int workerCount;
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

    /** 进行中的生成上下文（sessionId → 运行上下文），供会话终止定位生成线程与工具进程 */
    private final Map<Long, RunContext> runContexts = new ConcurrentHashMap<>();

    /** 实例标识（消费名按实例+序号隔离） */
    private final String instanceId = UUIDTool.getSimpleUUID();
    private volatile boolean running = false;
    private final List<Thread> workers = new ArrayList<>();

    /** SSE 转发线程池（单个转发阻塞于 XREAD 直到流结束，故用有界池控制并发） */
    private ThreadPoolTaskExecutor sseExecutor;


    // ==================== 生命周期（启动 / 停止） ====================

    /**
     * 启动：
     *  - 用 SmartLifecycle 而非 @PostConstruct：worker 依赖其他 Bean 与 Redis，须待容器刷新完成后再启动。
     *  - 每个消费线程以「实例标识 + 序号」为消费者名，同组竞争消费、跨节点横向扩展，设为守护线程。
     */
    @Override
    public void start() {

        // 建 SSE 转发线程池
        initSseExecutor();

        // 建任务消费组（幂等）：createGroup 自带 MKSTREAM，流缺失时自动建流；组已存在时以 BUSYGROUP 收敛
        initGroup();

        // 拉起 workerCount 个消费线程（守护线程，跨节点竞争消费）
        for (int i = 0; i < workerCount; i++) {
            String consumer = "worker-" + instanceId + "-" + i;
            Thread thread = new Thread(() -> consumeLoop(consumer), consumer);
            thread.setDaemon(true);
            workers.add(thread);
            thread.start();
        }

        running = true;
        logger.info("Chat worker 启动完成, instanceId={}, count={}", instanceId, workerCount);
    }

    /**
     * 停止：
     */
    @Override
    public void stop() {
        running = false;

        // 等待各消费线程退出（每线程最多等待 3s），最后关闭 SSE 转发线程池
        for (Thread worker : workers) {
            try {
                worker.join(3000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        workers.clear();

        // 关闭 SSE 转发线程池
        shutdownSseExecutor();
        logger.info("Chat worker 已停止, instanceId={}", instanceId);
    }

    /**
     * 返回 worker 运行状态（SmartLifecycle 约定）
     */
    @Override
    public boolean isRunning() {
        return running;
    }

    /**
     * 建 SSE 转发线程池
     *
     * 队列容量必须为 0（SynchronousQueue）：否则 ThreadPoolExecutor 在队列未满前不会扩到 maxPoolSize，
     * 「最大并发」会被 corePoolSize 压制；转发任务是长连接，排队连接同样是不可接受的资源占用。
     */
    private void initSseExecutor() {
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
    private void shutdownSseExecutor() {
        if (sseExecutor != null) {
            sseExecutor.shutdown();
        }
    }

    /**
     * 初始化任务消费组（幂等）：createGroup 自带 MKSTREAM，流缺失时自动建流；组已存在时以 BUSYGROUP 收敛
     */
    private void initGroup() {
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

    // ==================== 业务入口操作：发送、续传、取消、错误 ====================

    /**
     * 投递生成任务： 【1/3：user -> [add] task-queue】`
     *  - 本质：通过 Redis Stream XADD 投递任务（worker 以消费组身份竞争消费）；
     */
    public void submit(long msgId, long agentId, long sessionId, String content) {
        addTask(msgId, agentId, sessionId, content);
    }

    /**
     * 打开 SSE 连接： 【2/3：async-thread -> [pull] result-queue -> [send] sse 】`
     *  - 本质：通过 Redis Stream XREAD 阻塞拉取结果流并转发为 SSE；
     *
     * @param msgId 助手消息主键（结果流标识）
     * @param lastEventId 上次接收到的事件 ID，用于续传
     */
    public SseEmitter open(long msgId, String lastEventId) {
        SseEmitter emitter = new SseEmitter(streamTimeout);
        // 超时生成先结算：避免刷新/续传时永远停留在「运行中」
        if (settleStale(msgId)) {
            sendError(emitter, "生成已超时，请重新发送");
            return emitter;
        }
        try {
            sseExecutor.execute(() -> {
                try {
                    // 异步处理：
                    streamResult(emitter, msgId, lastEventId);
                    emitter.complete();
                } catch (Exception e) {
                    logger.warn("对话流转发异常, msgId={}, err={}", msgId, e.getMessage());
                    sendError(emitter, e.getMessage());
                }
            });
        } catch (TaskRejectedException e) {
            logger.warn("对话转发并发已满, err={}", e.getMessage());
            sendError(emitter, "服务繁忙，请稍后重试");
        }
        return emitter;
    }

    /**
     * 错误连接：下发 error 终态并结束
     */
    public SseEmitter error(String message) {
        SseEmitter emitter = new SseEmitter(streamTimeout);
        sendError(emitter, message);
        return emitter;
    }

    /**
     * 结算超时生成：生成中消息超过阈值仍无终态时回填失败态，避免前端永远显示「运行中」
     *
     * @return 是否已结算
     */
    private boolean settleStale(long msgId) {
        try {
            SessionMsg msg = sessionMsgMapper.load(msgId);
            if (msg == null || msg.getStatus() != SessionMsgStatusEnum.GENERATING.getCode() || msg.getAddTime() == null) {
                return false;
            }
            if (System.currentTimeMillis() - msg.getAddTime().getTime() < STALE_GENERATION_MILLIS) {
                return false;
            }
            LlmChatTool.ChatText partial = new LlmChatTool.ChatText(
                    msg.getContent(), msg.getReasoning(), false, msg.getUsage(), msg.getSteps());
            LlmChatTool.ChatText result = sessionResultTool.failed(partial.getContent(), partial.getThinking(), "生成超时");
            sessionResultTool.save(msgId, msg.getSessionId(), withTextSuffix(msg.getParts(), result.getContent()),
                    result, SessionMsgStatusEnum.FAILED.getCode());
            logger.warn("生成超时结算, msgId={}, sessionId={}", msgId, msg.getSessionId());
            return true;
        } catch (Exception e) {
            // 兜底查询失败不应阻断正常发送/续传
            logger.warn("生成超时结算失败, msgId={}, err={}", msgId, e.getMessage());
            return false;
        }
    }

    /**
     * 结算会话内所有生成中消息为中断：本节点无进行中生成时（worker 重启 / 队列丢失）的终止兜底
     *
     * 注意：跨节点共享数据库时，本节点无法感知其它节点在途生成，存在误结算可能；
     * 当前以「单节点生成」为前提，多节点部署需改为心跳/租约判定。
     *
     * @return 结算条数
     */
    public int settle(long sessionId) {
        int count = 0;
        for (SessionMsg msg : sessionMsgMapper.listBySessionId(sessionId)) {
            if (msg.getStatus() != SessionMsgStatusEnum.GENERATING.getCode()) {
                continue;
            }
            LlmChatTool.ChatText partial = new LlmChatTool.ChatText(
                    msg.getContent(), msg.getReasoning(), false, msg.getUsage(), msg.getSteps());
            LlmChatTool.ChatText result = sessionResultTool.terminated(partial);
            sessionResultTool.save(msg.getId(), sessionId, withTextSuffix(msg.getParts(), result.getContent()),
                    result, SessionMsgStatusEnum.ABORTED.getCode());
            count++;
        }
        return count;
    }

    /**
     * 终止会话进行中的生成：中断生成线程并回收工具进程
     *
     * @return 是否存在进行中的生成
     */
    public boolean cancel(long sessionId) {
        RunContext context = runContexts.get(sessionId);
        if (context == null) {
            return false;
        }
        context.cancelled().set(true);
        // 先中断生成线程（打断流式阻塞读），再回收进程：
        // 进程回收逐个句柄最多等待 5s，若放在中断之前，迟到的中断可能落到 worker 复用的下一条会话任务上
        context.thread().interrupt();
        SkillShellTracker shellTracker = context.shellTracker().get();
        if (shellTracker != null) {
            shellTracker.cancel();
        }
        return true;
    }


    // ==================== 会话队列操作（Redis Stream）：新增、查询、ACK状态 ====================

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
                        .maxlen(TASK_STREAM_MAXLEN)
                        .approximateTrimming(true)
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
     * 确认任务已处理：XACK，使其从消费组 PEL 中移除
     */
    private void ackTask(RecordId recordId) {
        stringRedisTemplate.opsForStream().acknowledge(
                AI_CHAT_TASK_TOPIC,
                AI_CHAT_TASK_CONSUME_GROUP,
                recordId
        );
    }

    /**
     * 认领长时间未确认的任务：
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

            // 提取 RecordId 数组
            RecordId[] ids = new RecordId[pending.size()];
            for (int i = 0; i < pending.size(); i++) {
                ids[i] = pending.get(i).getId();
            }

            // XCLAIM 批量认领：（将这些超时的消息从其他消费者的 PEL 中转移到当前消费者的 PEL 中，以便当前消费者可以重新处理这些消息。）
            return stringRedisTemplate.opsForStream().claim(AI_CHAT_TASK_TOPIC, AI_CHAT_TASK_CONSUME_GROUP, consumer, minIdle, ids);
        } catch (Exception e) {
            logger.warn("Chat 任务认领失败, err={}", e.getMessage());
            return Collections.emptyList();
        }
    }

    // ==================== 会话消费操作：对话Queue消费 + LLM处理 + 结果Queue写入 ====================

    /**
     * 会话线程消费：【3/3：worker-thread -> [pull] task-queue -> handleTask (LLM chat) -> [add] result-queue】
     */
    private void consumeLoop(String consumer) {
        long lastReclaim = 0L;
        while (running) {
            // 1、检查并清除‌当前线程中断状态
            Thread.interrupted();

            // 2、process
            try {
                // 2.1、认领超时任务：避免 worker 宕机导致的 PEL 消息永远不被消费
                long now = System.currentTimeMillis();
                if (now - lastReclaim >= RECLAIM_INTERVAL_MILLIS) {
                    lastReclaim = now;
                    // 认领空闲阈值：生成最长时长 + 60s（只认领明显超时的 PEL 消息，在途任务不会误抢）
                    Duration reclaimIdle = Duration.ofMillis(streamTimeout + 60_000);
                    // process
                    for (MapRecord<String, Object, Object> record : reclaimTasks(consumer, reclaimIdle)) {
                        handleTask(record);
                    }
                }

                // 2.2、阻塞拉取新任务：同组竞争消费
                List<MapRecord<String, Object, Object>> records = pollTasks(consumer);
                if (records != null) {
                    // process
                    for (MapRecord<String, Object, Object> record : records) {
                        handleTask(record);
                    }
                }
            } catch (Throwable e) {
                // 3、消费异常自愈：Redis 数据被清空（flush/重启/误删）导致任务流与消费组丢失时自动重建，其余异常仅记录；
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
     * 消费单条任务：解析 → 生成（增量写结果流）→ 回填消息 → 写终态 → 确认
     *
     *  - 成功回填 status=1（命中输出长度上限为 status=4）；失败回填 status=2、人工终止回填 status=3（均保留已生成的部分内容，终止时追加终止提示），
     *  - 失败写 {@code error} 终态；无论成败都写 {@code done} 终态并 XACK。bootstrap 记录无 msgId，直接确认丢弃。
     */
    private void handleTask(MapRecord<String, Object, Object> record) {

        // 1、解析任务参数
        Map<Object, Object> fields = record.getValue();
        long msgId = parseLong(fields.get("msgId"));
        if (msgId <= 0) {
            ackTask(record.getId());
            return;
        }
        long sessionId = parseLong(fields.get("sessionId"));
        long agentId = parseLong(fields.get("agentId"));
        String content = str(fields.get("content"));

        // 2、登记运行上下文：（供终止定位生成线程与工具进程），并累积增量以便失败/终止回填
        RunContext context = new RunContext(Thread.currentThread(), new AtomicReference<>(), new AtomicBoolean());
        runContexts.put(sessionId, context);

        // 3、累积增量：思考过程与回复内容；按发生顺序记录执行过程片段（思考/工具/正文）
        StringBuilder replyText = new StringBuilder();
        StringBuilder thinkText = new StringBuilder();
        List<Map<String, Object>> parts = new ArrayList<>();
        Map<String, Map<String, Object>> toolParts = new HashMap<>();
        long[] lastSnapshotAt = {System.currentTimeMillis()};
        java.util.function.Consumer<String> onThinking = delta -> {
            thinkText.append(delta);
            appendTextPart(parts, "thinking", delta);
            logger.debug("appendResult thinkText, msgId={}, delta={}", msgId, delta);
            appendResult(msgId, EVENT_THINKING, delta);
            snapshotIfDue(msgId, lastSnapshotAt, replyText, thinkText, parts);
        };
        java.util.function.Consumer<String> onContent = delta -> {
            replyText.append(delta);
            appendTextPart(parts, "text", delta);
            logger.debug("appendResult replyText, msgId={}, delta={}", msgId, delta);
            appendResult(msgId, EVENT_MESSAGE, delta);
            snapshotIfDue(msgId, lastSnapshotAt, replyText, thinkText, parts);
        };
        ToolCallListener onToolCall = event -> {
            applyToolPart(parts, toolParts, event);
            appendResult(msgId, EVENT_TOOL, GSON.toJson(event));
            // 工具结束是关键节点：回写一次执行过程快照，生成进程异常时仍可从数据库恢复
            if (!ToolCallEvent.STATUS_RUNNING.equals(event.status())) {
                lastSnapshotAt[0] = System.currentTimeMillis();
                sessionResultTool.snapshot(msgId, replyText.toString(), thinkText.toString(), GSON.toJson(parts));
            }
        };

        // 4、执行生成：
        LlmChatTool.ChatText chatText = null;
        Throwable failure = null;
        try {
            // Agent 校验 → 装配历史/工具/RAG → harness 流式对话
            chatText = llmChat(msgId, agentId, sessionId, content, onThinking, onContent, onToolCall, context);
        } catch (Throwable e) {
            failure = e;
        } finally {
            // 先清中断标志，保证收尾的 Redis/DB 写入不被中断
            Thread.interrupted();

            // 5、清理运行上下文与工具进程：
            runContexts.remove(sessionId, context);
            SkillShellTracker shellTracker = context.shellTracker().get();
            if (shellTracker != null) {
                shellTracker.cancel();
            }

            // 6、写终态与回填消息（含执行过程片段，供刷新后按原顺序回放）：
            if (context.cancelled().get()) {
                // a、人工终止：静默结束，回填已生成内容并追加终止提示（status=3）
                logger.info("Chat 生成已终止, msgId={}, sessionId={}", msgId, sessionId);
                // 正常返回时优先用完整结果，异常中断时用已累积的增量
                LlmChatTool.ChatText partial = chatText != null
                        ? chatText
                        : new LlmChatTool.ChatText(replyText.toString(), thinkText.toString());
                LlmChatTool.ChatText result = sessionResultTool.terminated(partial);
                syncTextPart(parts, result.getContent());
                sessionResultTool.save(msgId, sessionId, GSON.toJson(parts), result,
                        SessionMsgStatusEnum.ABORTED.getCode());
            } else if (failure != null) {
                // b、生成失败：先回填正文与状态（status=2，追加失败提示保证正文非空），再下发 error 终态，保证前端收到 error 后回读消息时正文与状态已就绪，不会停留在"思考中"占位
                String errorMsg = failure.getMessage()!=null ? failure.getMessage() : failure.toString();
                logger.error("Chat 生成失败, msgId={}, sessionId={}, err={}", msgId, sessionId, errorMsg, failure);

                LlmChatTool.ChatText result = sessionResultTool.failed(replyText.toString(), thinkText.toString(), errorMsg);
                syncTextPart(parts, result.getContent());
                sessionResultTool.save(msgId, sessionId, GSON.toJson(parts), result,
                        SessionMsgStatusEnum.FAILED.getCode()
                );
                appendResult(msgId, EVENT_ERROR, errorMsg);
            } else {
                // c、生成成功：回填完整结果（status=1；命中输出长度上限时为截断 status=4）
                int status = chatText != null && chatText.isTruncated()
                        ? SessionMsgStatusEnum.TRUNCATED.getCode()
                        : SessionMsgStatusEnum.DONE.getCode();
                sessionResultTool.save(msgId, sessionId, GSON.toJson(parts), chatText, status);
            }

            // 7、写终态（done/error）并 XACK，避免客户端 SSE 阻塞等待
            appendResult(msgId, EVENT_DONE, "");
            // ack 任务，避免 PEL 堆积
            ackTask(record.getId());
        }
    }

    // ==================== 任务结果队列操作（Redis Stream）： ====================

    /**
     * 构建结果流 key：xxl:ai:chat:result:{msgId}
     */
    private String buildResultKey(long msgId) {
        return AI_CHAT_TASK_RESULT + msgId;
    }

    /**
     * 写入结果流条目：XADD 结果流（msgId 作为 stream key 后缀）
     */
    private void appendResult(long msgId, String type, String data) {

        // 1、写入结果流
        String key = buildResultKey(msgId);
        stringRedisTemplate.opsForStream().add(StreamRecords
                .mapBacked(Map.of(
                        "type", type,
                        "data", data == null ? "" : data
                ))
                .withStreamKey(key));

        // 2、完整终态（done/error）写入时：直接设置 TTL 并清理续期记录；
        long now = System.currentTimeMillis();
        if (EVENT_DONE.equals(type) || EVENT_ERROR.equals(type)) {
            stringRedisTemplate.expire(key, resultTtlSeconds, TimeUnit.SECONDS);
            resultExpireAt.remove(msgId);
            return;
        }

        // 3、非终态条目写入时：按半 TTL 续期（避免频繁续期），保证断线/刷新可续传时间窗
        Long last = resultExpireAt.get(msgId);
        if (last == null || now - last >= resultTtlSeconds * 1000 / 2) {
            stringRedisTemplate.expire(key, resultTtlSeconds, TimeUnit.SECONDS);
            resultExpireAt.put(msgId, now);
        }
    }

    /**
     * 查询结果流条目：XREAD 从结果流按 {@code fromId} 之后阻塞读取条目
     */
    private List<MapRecord<String, Object, Object>> readResults(long msgId, String fromId) {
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

    // ==================== 任务结构监控 & SSE 转发 ====================

    /**
     * 任务结果流处理：监控结果流 + 转发 SSE 事件，支持断点续传
     *
     * @param emitter SSE 连接
     * @param msgId 助手消息主键（结果流标识）
     * @param lastEventId 上次接收到的事件 ID，用于续传
     */
    private void streamResult(SseEmitter emitter, long msgId, String lastEventId) {

        // 1、注册 SSE 连接回调：连接完成/超时/异常时置取消标志，终止转发循环
        AtomicBoolean cancelled = new AtomicBoolean(false);
        emitter.onCompletion(() -> cancelled.set(true));
        emitter.onTimeout(() -> cancelled.set(true));
        emitter.onError(e -> cancelled.set(true));

        // 2、参数初始化：续传起点、超时截止、连续异常计数
        String fromId = (lastEventId == null || lastEventId.isBlank()) ? "0" : lastEventId;
        long deadline = System.currentTimeMillis() + streamTimeout;
        int errorCount = 0;

        // 3、下发结果流标识事件：客户端可据此订阅后续事件，或在断线/刷新后续传
        sendEvent(emitter, EVENT_STREAM, String.valueOf(msgId), null, cancelled);

        // 4、循环读取结果流并转发 SSE：
        while (!cancelled.get()) {
            if (System.currentTimeMillis() > deadline) {
                logger.warn("对话流转发超时, msgId={}", msgId);
                break;
            }

            // 4.1、阻塞拉取结果流条目（XREAD），异常时连续失败达阈值才中断，客户端可再续传
            List<MapRecord<String, Object, Object>> records;
            try {
                records = readResults(msgId, fromId);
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

            // 4.2、无新条目时发送空闲心跳，防止网关/浏览器因长时间无数据断开
            if (records == null || records.isEmpty()) {
                // 空闲心跳，防止网关/浏览器因长时间无数据断开
                sendEvent(emitter, EVENT_PING, "ping", null, cancelled);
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
                if (EVENT_DONE.equals(type) || EVENT_ERROR.equals(type)) {
                    return;
                }
            }
        }
    }

    /**
     * 下发错误事件：（{@code error} 终态）并结束 SSE 连接；发送失败忽略
     */
    private void sendError(SseEmitter emitter, String msg) {
        try {
            emitter.send(SseEmitter.event().name(EVENT_ERROR).data(msg == null ? "生成失败" : msg));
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

    // ==================== LLM 流式交互 ====================

    /**
     * LLM 流式交互：增量回调写思考流与内容流，最终返回完整内容与思考文本
     *
     * @param msgId 助手消息主键（结果流标识）
     * @param agentId 代理ID
     * @param sessionId 会话ID
     * @param content 内容
     * @param onThinking 思考流回调
     * @param onContent 内容流回调
     * @param onToolCall 工具调用轨迹回调
     * @param context 运行上下文
     * @return 完整内容与思考文本
     * @throws Exception 异常
     */
    private LlmChatTool.ChatText llmChat(long msgId,
                                         long agentId,
                                         long sessionId,
                                         String content,
                                         java.util.function.Consumer<String> onThinking,
                                         java.util.function.Consumer<String> onContent,
                                         ToolCallListener onToolCall,
                                         RunContext context) throws Exception {

        // 1、解析模型运行时：
        // 生成发生在 worker 节点，需以 agent_id 重新校验 Agent 可用性（请求节点与 worker 可能不同）
        Agent agent = chatService.requireReadyAgentById(agentId);
        Response<SupplierRuntime> runtimeResp = supplierService.loadRuntime(agent.getSpaceId(),
                agent.getModelSupplierId(), agent.getModelId());
        if (!runtimeResp.isSuccess()) {
            throw new IllegalStateException(runtimeResp.getMsg());
        }
        SupplierRuntime runtime = runtimeResp.getData();
        if (runtime.getModelType() != 0) {
            throw new IllegalStateException("所选模型不是对话模型");
        }

        // 2、装配生成上下文：

        // 2.1、历史消息（跳过未完成助手占位，去除重复注入的本轮提问）
        ContentTool.History history = contentTool.loadHistory(sessionId, msgId);

        // 2.2、会话与系统指令：访客标识作为工作区隔离维度（user_{visitorId}）
        Session session = sessionMapper.load(sessionId);
        String visitorId = session == null ? null : session.getVisitorId();
        String systemPrompt = contentTool.buildSystemPrompt(agent, session);

        // 2.3、工具装配：MCP 工具 + Skill 工具（无技能时不注册）+ 按 Agent 开关装配的文件/终端工具
        SkillShellTracker shellTracker = runtimeToolFactory.newShellTracker(agent.getSpaceId(), agent.getId(), visitorId);
        context.shellTracker().set(shellTracker);
        // 竞争兜底：跟踪器登记前已被终止，立即回收
        if (context.cancelled().get()) {
            shellTracker.cancel();
        }
        Object[] tools = toolAssemblyTool.build(agent, shellTracker, visitorId);

        // 2.4、RAG Advisor 装配：降级提示先写入思考流，并并入最终思考文本，保证刷新后一致
        ContentTool.Advisors contentAdvisors = contentTool.buildAdvisors(agent);
        StringBuilder noticeText = new StringBuilder();
        for (String notice : contentAdvisors.notices()) {
            if (onThinking != null) {
                onThinking.accept(notice);
            }
            noticeText.append(notice);
        }

        // 3、harness 流式对话：增量回调写思考流与内容流，最终返回完整内容与思考文本
        LlmChatTool.ChatText chatText = llmChatTool.chat(runtime, systemPrompt, history.roles(), history.contents(),
                content, tools, contentAdvisors.advisors(), "xxl-ai-session-" + sessionId, onThinking, onContent, onToolCall);
        if (!noticeText.isEmpty()) {
            chatText = new LlmChatTool.ChatText(chatText.getContent(), noticeText + chatText.getThinking());
        }
        return chatText;
    }

    // ==================== 执行过程片段（思考 / 工具 / 正文，按发生顺序） ====================

    /**
     * 节流快照：文本流式期间按最小间隔回写已生成内容与步骤，提升生成进程异常时的可恢复性
     */
    private void snapshotIfDue(long msgId, long[] lastSnapshotAt,
                               StringBuilder replyText, StringBuilder thinkText, List<Map<String, Object>> parts) {
        long now = System.currentTimeMillis();
        if (now - lastSnapshotAt[0] < SNAPSHOT_INTERVAL_MILLIS) {
            return;
        }
        lastSnapshotAt[0] = now;
        sessionResultTool.snapshot(msgId, replyText.toString(), thinkText.toString(), GSON.toJson(parts));
    }

    /**
     * 追加文本片段：与上一段同类型则合并，否则新起一段（保持思考、工具、正文的交替顺序）
     */
    private static void appendTextPart(List<Map<String, Object>> parts, String type, String delta) {
        Map<String, Object> last = parts.isEmpty() ? null : parts.get(parts.size() - 1);
        if (last != null && type.equals(last.get("type"))) {
            last.put("text", String.valueOf(last.get("text")) + delta);
            return;
        }
        Map<String, Object> part = new LinkedHashMap<>();
        part.put("type", type);
        part.put("text", delta);
        parts.add(part);
    }

    /**
     * 应用工具调用事件：开始事件新增工具片段，结束事件按 id 回填状态、结果与耗时
     */
    private static void applyToolPart(List<Map<String, Object>> parts,
                                      Map<String, Map<String, Object>> toolParts,
                                      ToolCallEvent event) {
        Map<String, Object> part = toolParts.get(event.id());
        if (part == null) {
            Map<String, Object> tool = new LinkedHashMap<>();
            tool.put("id", event.id());
            tool.put("name", event.name());
            tool.put("status", event.status());
            if (event.label() != null) {
                tool.put("label", event.label());
            }
            if (event.args() != null) {
                tool.put("args", event.args());
            }
            part = new LinkedHashMap<>();
            part.put("type", "tool");
            part.put("tool", tool);
            parts.add(part);
            toolParts.put(event.id(), part);
            return;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> tool = (Map<String, Object>) part.get("tool");
        tool.put("status", event.status());
        if (event.label() != null) {
            tool.put("label", event.label());
        }
        if (event.result() != null) {
            tool.put("result", event.result());
        }
        if (event.details() != null) {
            tool.put("details", event.details());
        }
        tool.put("durationMs", event.durationMs());
    }

    /**
     * 把「正文末尾追加的提示文案」同步到已落库的步骤 JSON，保证快照/结算后步骤回放与正文一致
     */
    private static String withTextSuffix(String partsJson, String content) {
        if (partsJson == null || partsJson.isBlank() || content == null) {
            return partsJson;
        }
        try {
            List<Map<String, Object>> parts = GSON.fromJson(partsJson, PART_LIST_TYPE);
            if (parts == null) {
                return partsJson;
            }
            syncTextPart(parts, content);
            return GSON.toJson(parts);
        } catch (Exception e) {
            return partsJson;
        }
    }

    /**
     * 同步正文片段：失败/终止时回填内容会在正文末尾追加提示文案，
     * 需把该后缀并入最后一个正文片段，保证刷新后步骤回放与落库正文一致。
     */
    private static void syncTextPart(List<Map<String, Object>> parts, String content) {
        if (content == null) {
            return;
        }
        StringBuilder joined = new StringBuilder();
        for (Map<String, Object> part : parts) {
            if ("text".equals(part.get("type"))) {
                joined.append(part.get("text"));
            }
        }
        if (!content.startsWith(joined.toString())) {
            return;
        }
        String suffix = content.substring(joined.length());
        if (suffix.isEmpty()) {
            return;
        }
        for (int index = parts.size() - 1; index >= 0; index--) {
            if ("text".equals(parts.get(index).get("type"))) {
                parts.get(index).put("text", String.valueOf(parts.get(index).get("text")) + suffix);
                return;
            }
        }
        appendTextPart(parts, "text", suffix);
    }

    // ==================== 通用工具方法 ====================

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
     * null 安全字符串转换
     */
    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    /**
     * 生成运行上下文：生成线程（终止时中断）、后台进程跟踪器（装配后登记，终止/结束时回收）、终止标记
     */
    private record RunContext(Thread thread,
                              AtomicReference<SkillShellTracker> shellTracker,
                              AtomicBoolean cancelled) {
    }

}
