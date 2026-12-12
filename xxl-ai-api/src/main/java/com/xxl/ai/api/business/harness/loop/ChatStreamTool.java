package com.xxl.ai.api.business.harness.loop;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.harness.content.ContentTool;
import com.xxl.ai.api.business.harness.model.LlmChatTool;
import com.xxl.ai.api.business.harness.model.ModelStepListener;
import com.xxl.ai.api.business.harness.runtime.RuntimeToolFactory;
import com.xxl.ai.api.business.harness.runtime.SkillShellTracker;
import com.xxl.ai.api.business.harness.session.SessionEventTool;
import com.xxl.ai.api.business.harness.session.SessionResultTool;
import com.xxl.ai.api.business.harness.session.SessionStateTool;
import com.xxl.ai.api.business.harness.tool.ToolAssemblyTool;
import com.xxl.ai.api.business.harness.tool.ToolBinding;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.business.supplier.enums.ModelTypeEnum;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.ai.api.business.supplier.service.SupplierService;
import com.xxl.ai.api.framework.util.I18nUtil;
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

import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 对话流工具（harness 运行时）：对话流的「发送/续传入口 + 生成 worker + 结果流 + SSE 转发」一体
 *
 * 【完整会话流程】
 * 1、发送（请求侧，业务 ChatService 调用）：
 *    {@link #submit} 投递任务（XADD 任务队列）→ {@link #open} 打开 SSE 连接；
 * 2、生成（worker 侧，{@link #start} 拉起的消费线程）：
 *    {@link #consumeLoop} → {@link #handleTask} → {@link #llmChat}（Agent 校验/装配 → LlmChatTool 流式）；
 *    增量经回调 → {@link #appendResult} 写结果流；执行过程写 Session Event；结束 → SessionStateTool 结算；
 * 3、下发与续传（连接侧）：
 *    {@link #streamResult} 从结果流 XREAD 转发为 SSE；携带 lastEventId 时从断点之后重放，不重新生成。
 *
 * 【数据归属】
 *    Message：用户输入 + 助手最终输出；Event：模型步骤 / 工具 / 提示 / 重试 / 错误；Session：状态 + 指标。
 *    Redis 结果流只负责 SSE 增量与续传，与 DB 事件互不替代。
 *
 * @author xxl-ai 2026-09-19
 */
@Component
public class ChatStreamTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ChatStreamTool.class);

    private static final Gson GSON = new Gson();

    /** 任务队列：stream key */
    private static final String AI_CHAT_TASK_TOPIC = "xxl:ai:chat:tasks";
    /** 任务队列：消费组 group */
    private static final String AI_CHAT_TASK_CONSUME_GROUP = "default-group";
    /** 任务结果：stream key 前缀（+ msgId） */
    private static final String AI_CHAT_TASK_RESULT = "xxl:ai:chat:result:";

    /** 数据快照最小间隔（毫秒）：文本流式期间节流回写，兼顾恢复能力与写库压力 */
    private static final long SNAPSHOT_INTERVAL_MILLIS = 3000;
    /** 连续失败上限：连续失败达到该次数后终止本轮（首次 + 最多 4 次重试） */
    private static final int MAX_CONSECUTIVE_FAILURES = 5;
    /** 重试间隔（毫秒） */
    private static final long RETRY_DELAY_MILLIS = 3000;
    /** 生成超时阈值（毫秒）：超过仍无终态视为 worker 异常/队列丢失，结算为失败避免永远运行中 */
    private static final long STALE_GENERATION_MILLIS = 30 * 60 * 1000L;

    /** 任务队列最大长度（近似裁剪） */
    private static final long TASK_STREAM_MAXLEN = 5000;
    /** XREAD 阻塞窗口(ms)：空闲轮询/心跳间隔，须小于 spring.data.redis.timeout */
    private static final long READ_BLOCK_MILLIS = 5000;
    /** 单次批量读取条数 */
    private static final long READ_BATCH_SIZE = 50;

    /** 单个工具定义 token 的粗略估算值（仅用于会话观测分项展示） */
    private static final int TOOL_DEFINITION_TOKENS_ESTIMATE = 300;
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
    private SessionMessageMapper sessionMessageMapper;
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
    @Resource
    private SessionEventTool sessionEventTool;
    @Resource
    private SessionStateTool sessionStateTool;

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
     *  - 先结算上次进程遗留的运行态，再拉起消费线程（实例标识 + 序号作为消费者名）。
     */
    @Override
    public void start() {

        // 1、结算遗留运行态：running 消息 → error、running 事件 → aborted、running 会话 → failed
        sessionStateTool.settleInterrupted();

        // 2、建 SSE 转发线程池
        initSseExecutor();

        // 3、建任务消费组（幂等）
        initGroup();

        // 4、拉起 workerCount 个消费线程（守护线程，跨节点竞争消费）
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
     * 停止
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
            SessionMessage msg = sessionMessageMapper.load(msgId);
            if (msg == null || !SessionMessageStatusEnum.RUNNING.getCode().equals(msg.getStatus()) || msg.getAddTime() == null) {
                return false;
            }
            if (System.currentTimeMillis() - msg.getAddTime().getTime() < STALE_GENERATION_MILLIS) {
                return false;
            }
            settleMessage(msg, sessionResultTool.failedNotice("生成超时"), SessionMessageStatusEnum.ERROR, SessionStatusEnum.FAILED);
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
        for (SessionMessage msg : sessionMessageMapper.listBySessionId(sessionId)) {
            if (!SessionMessageStatusEnum.RUNNING.getCode().equals(msg.getStatus())) {
                continue;
            }
            settleMessage(msg, sessionResultTool.terminatedNotice(),
                    SessionMessageStatusEnum.ABORTED, SessionStatusEnum.ABORTED);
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

    /**
     * 结算单条生成中消息：收敛事件 → 写提示事件 → 回填消息终态 → 结算会话状态
     */
    private void settleMessage(SessionMessage msg, String notice, SessionMessageStatusEnum messageStatus,
                               SessionStatusEnum sessionStatus) {
        long sessionId = msg.getSessionId();
        sessionEventTool.finishByMessageIds(List.of(msg.getId()), SessionEventStatusEnum.ABORTED.getCode());
        long noticeEventId = SessionMessageStatusEnum.ERROR.equals(messageStatus)
                ? sessionEventTool.appendError(sessionId, msg.getId(), 0, notice)
                : sessionEventTool.appendNotice(sessionId, msg.getId(), 0, notice);
        sessionStateTool.applyWatermark(sessionId, noticeEventId);
        String error = SessionMessageStatusEnum.ERROR.equals(messageStatus) ? notice : null;
        /* 人工终止：正文直接写终止备注（与 Desk 一致），生成中的半截正文不进入消息正文 */
        String content = SessionMessageStatusEnum.ABORTED.equals(messageStatus)
                ? notice
                : msg.getContent();
        sessionResultTool.save(msg.getId(), content, error, messageStatus.getCode(), new Date());
        sessionStateTool.settle(sessionId, sessionStatus);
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
     * 认领长时间未确认的任务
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

        // 2、幂等校验：任务重复投递 / 启动结算后认领时，仅处理仍在生成中的助手消息
        SessionMessage taskMessage = sessionMessageMapper.load(msgId);
        if (taskMessage == null
                || !SessionMessageStatusEnum.RUNNING.getCode().equals(taskMessage.getStatus())) {
            ackTask(record.getId());
            return;
        }

        // 3、登记运行上下文：（供终止定位生成线程与工具进程），并累积增量以便失败/终止回填
        RunContext context = new RunContext(Thread.currentThread(), new AtomicReference<>(),
                new AtomicBoolean(), new AtomicReference<>());
        runContexts.put(sessionId, context);

        // 3、累积增量：思考过程与回复内容；按发生顺序记录执行过程片段（思考/工具/正文）
        StringBuilder replyText = new StringBuilder();
        AtomicReference<String> lastStepContent = new AtomicReference<>("");
        AtomicReference<String> lastStepFinishReason = new AtomicReference<>("");
        AtomicInteger stepNo = new AtomicInteger(0);
        AtomicReference<StepBuffer> currentStep = new AtomicReference<>();
        /* 上一轮结束（工具执行完成 / 上一步骤结算）时刻：工具轮次的模型请求起点 */
        long[] lastBoundaryAt = {System.currentTimeMillis()};
        Map<String, ToolRef> toolRefs = new HashMap<>();
        long[] lastSnapshotAt = {System.currentTimeMillis()};

        java.util.function.Consumer<String> onThinking = delta -> {
            StepBuffer step = currentStep.get();
            if (step != null) {
                step.thinking.append(delta);
            }
            appendResult(msgId, ChatStreamEventEnum.THINKING.getCode(), thinkingData(step, stepNo.get(), delta));
            snapshotIfDue(msgId, lastSnapshotAt, currentStep, context.requestTrace());
        };
        java.util.function.Consumer<String> onContent = delta -> {
            StepBuffer step = currentStep.get();
            if (step != null) {
                step.content.append(delta);
            }
            replyText.append(delta);
            appendResult(msgId, ChatStreamEventEnum.MESSAGE.getCode(), delta);
            snapshotIfDue(msgId, lastSnapshotAt, currentStep, context.requestTrace());
        };
        ModelStepListener onModelStep = new ModelStepListener() {
            @Override
            public void onStepStart() {
                /* 工具轮次已在 onToolCall 开启步骤：复用，不重复开步 */
                if (currentStep.get() != null) {
                    return;
                }
                int step = stepNo.incrementAndGet();
                long eventId = sessionEventTool.startModel(sessionId, msgId, step,
                        modelLlmData(context.requestTrace().get(), "", modelResponse("", "", null)));
                currentStep.set(new StepBuffer(eventId));
            }

            @Override
            public void onStepEnd(ModelStep modelStep) {
                StepBuffer step = currentStep.getAndSet(null);
                if (step == null) {
                    return;
                }
                String responseText = modelStep.content() == null ? "" : modelStep.content();
                lastStepContent.set(responseText);
                lastStepFinishReason.set(modelStep.finishReason() == null ? "" : modelStep.finishReason());
                /* 用户已终止：即便模型刚好返回完整内容，事件也按 aborted 收敛 */
                String status = context.cancelled().get()
                        ? SessionEventStatusEnum.ABORTED.getCode()
                        : SessionEventStatusEnum.SUCCESS.getCode();
                /* 工具轮次在工具开始时已确定模型响应结束时刻，避免把工具执行耗时计入模型步骤 */
                long duration = stepDuration(step, modelStep.durationMs());
                sessionEventTool.finishModel(step.eventId,
                        modelLlmData(context.requestTrace().get(), modelStep.thinking(),
                                modelResponse(modelStep.thinking(), responseText, modelStep.finishReason())),
                        modelStep.usage(), duration, status);
                sessionStateTool.applyModel(sessionId, step.eventId, modelStep.usage(), duration);
                lastBoundaryAt[0] = System.currentTimeMillis();
            }

            @Override
            public void onStepError(ModelStep modelStep) {
                StepBuffer step = currentStep.getAndSet(null);
                if (step == null) {
                    return;
                }
                /* 用户终止时收敛为 aborted，其余中断按 error；失败尝试的正文只保留在事件与指标中 */
                String status = context.cancelled().get()
                        ? SessionEventStatusEnum.ABORTED.getCode()
                        : SessionEventStatusEnum.ERROR.getCode();
                long duration = stepDuration(step, modelStep.durationMs());
                sessionEventTool.finishModel(step.eventId,
                        modelLlmData(context.requestTrace().get(), modelStep.thinking(),
                                modelResponse(modelStep.thinking(), modelStep.content(), modelStep.finishReason())),
                        modelStep.usage(), duration, status);
                sessionStateTool.applyModel(sessionId, step.eventId, modelStep.usage(), duration);
                lastBoundaryAt[0] = System.currentTimeMillis();
            }
        };
        ToolCallListener onToolCall = event -> {
            if (ToolCallEvent.STATUS_RUNNING.equals(event.status())) {
                /* 工具轮次无正文时也先开启模型步骤：工具归属于发起它的模型请求，避免空步骤 */
                if (currentStep.get() == null) {
                    onModelStep.onStepStart();
                    StepBuffer opened = currentStep.get();
                    if (opened != null) {
                        /* 该轮模型请求起点为上一次工具结束 / 上一步骤结算时刻 */
                        opened.startedAt = lastBoundaryAt[0];
                    }
                }
                /* 工具开始执行即模型响应结束：步骤耗时只统计模型请求 */
                StepBuffer step = currentStep.get();
                if (step != null && step.endedAt == null) {
                    step.endedAt = System.currentTimeMillis();
                }
                long eventId = sessionEventTool.startTool(sessionId, msgId, stepNo.get(), event);
                toolRefs.put(event.id(), new ToolRef(eventId, event));
            } else {
                ToolRef ref = toolRefs.remove(event.id());
                if (ref != null) {
                    sessionEventTool.finishTool(ref.eventId, ref.startEvent, event);
                    sessionStateTool.applyTool(sessionId, ref.eventId, event.durationMs());
                }
                lastBoundaryAt[0] = System.currentTimeMillis();
            }
            appendResult(msgId, ChatStreamEventEnum.TOOL.getCode(), GSON.toJson(event));
        };

        // 5、执行生成：连续失败 5 次才终止，期间每次失败记录提示并自动重试
        LlmChatTool.ChatText chatText = null;
        Throwable failure = null;
        int failures = 0;
        while (true) {
            int attemptStart = replyText.length();
            /* 每次尝试重置步骤状态：失败尝试可能只开启了模型步骤、未走 onStepError */
            currentStep.set(null);
            lastBoundaryAt[0] = System.currentTimeMillis();
            try {
                chatText = llmChat(msgId, agentId, sessionId, content, onThinking, onContent, onToolCall, onModelStep, context);
                failure = null;
                break;
            } catch (Throwable e) {
                failure = e;
                failures++;
                /* 失败尝试的正文只保留在事件中，不进入最终消息正文 */
                replyText.setLength(attemptStart);
                /* 收尾本次尝试并清理运行时工具进程；收尾异常不阻断后续重试与终态 */
                closeFailedAttempt(sessionId, msgId, context, currentStep.getAndSet(null), toolRefs);
                if (context.cancelled().get() || failures >= MAX_CONSECUTIVE_FAILURES) {
                    break;
                }
                /* 重试提示：落 retry 事件（供观测）+ 按 retry 事件实时下发，让用户看到正在重试 */
                appendRetryNotice(sessionId, msgId, stepNo.get(), failures, failure);
                try {
                    Thread.sleep(RETRY_DELAY_MILLIS);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
        // 先清中断标志，保证收尾的 Redis/DB 写入不被中断
        Thread.interrupted();

        // 6、清理运行上下文
        runContexts.remove(sessionId, context);

        // 7、收尾当前模型步骤与工具进程（异常/终止未触发步骤回调时兜底）
        StepBuffer unfinished = currentStep.getAndSet(null);
        boolean cancelled = context.cancelled().get();
        String failureMessage = failure == null ? null
                : (failure.getMessage() != null ? failure.getMessage() : failure.toString());
        if (failureMessage != null && failures > 1) {
            failureMessage = I18nUtil.getString("chat_retry_final")
                    .replace("{0}", String.valueOf(failures))
                    .replace("{1}", failureMessage);
        }
        try {
            SkillShellTracker shellTracker = context.shellTracker().get();
            if (shellTracker != null) {
                shellTracker.cancel();
            }
            if (unfinished != null) {
                String stepStatus = cancelled ? SessionEventStatusEnum.ABORTED.getCode()
                        : SessionEventStatusEnum.ERROR.getCode();
                long unfinishedDuration = stepDuration(unfinished,
                        System.currentTimeMillis() - unfinished.startedAt);
                sessionEventTool.finishModel(unfinished.eventId,
                        modelLlmData(context.requestTrace().get(), unfinished.thinking.toString(),
                                modelResponse(unfinished.thinking.toString(), unfinished.content.toString(), null)),
                        null, unfinishedDuration, stepStatus);
                sessionStateTool.applyWatermark(sessionId, unfinished.eventId);
                /* 未完成步骤即为本轮最后一步：正文以其已产生内容为准（通常为空） */
                lastStepContent.set(unfinished.content.toString());
            }
            sessionEventTool.finishByMessageIds(List.of(msgId), SessionEventStatusEnum.ABORTED.getCode());
        } catch (Throwable e) {
            // 事件收尾失败不阻断消息终态与 SSE；否则客户端会永远等待 done
            logger.error("Chat 事件收尾失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }

        // 8、写终态：消息与提示事件为关键写入，会话指标/状态失败只记录日志
        Date endedAt = new Date();
        try {
            if (cancelled) {
                String terminatedNotice = sessionResultTool.terminatedNotice();
                long eventId = sessionEventTool.appendNotice(sessionId, msgId, stepNo.get(),
                        terminatedNotice);
                sessionStateTool.applyWatermark(sessionId, eventId);
                /* 正文直接写终止备注，生成中的半截正文不进入消息正文（与 Desk 一致） */
                sessionResultTool.save(msgId, terminatedNotice, null,
                        SessionMessageStatusEnum.ABORTED.getCode(), endedAt);
            } else if (failure != null) {
                logger.error("Chat 生成失败, msgId={}, sessionId={}, err={}", msgId, sessionId, failureMessage, failure);
                /* 终态失败文案已由 chat_retry_final 生成（含 [异常] 前缀），不再套一层通用失败提示 */
                long eventId = sessionEventTool.appendError(sessionId, msgId, stepNo.get(), failureMessage);
                sessionStateTool.applyWatermark(sessionId, eventId);
                sessionResultTool.save(msgId, replyText.toString(), failureMessage,
                        SessionMessageStatusEnum.ERROR.getCode(), endedAt);
            } else {
                if (chatText != null && chatText.isTruncated()) {
                    /* 传输中断：正文只取最后一步已产生的半截内容，截断提示落 error 字段 */
                    String truncatedNotice = sessionResultTool.truncatedNotice();
                    long eventId = sessionEventTool.appendNotice(sessionId, msgId, stepNo.get(), truncatedNotice);
                    sessionStateTool.applyWatermark(sessionId, eventId);
                    sessionResultTool.save(msgId, lastStepContent.get(), truncatedNotice,
                            SessionMessageStatusEnum.TRUNCATED.getCode(), endedAt);
                } else {
                    /* 最终消息只取最后一次模型步骤的正文：过程正文留在 model 事件中，不回退整轮 */
                    String finalContent = lastStepContent.get();
                    if (finalContent == null || finalContent.isEmpty()) {
                        logger.warn("Chat 本轮未生成最终正文, msgId={}, sessionId={}, finishReason={}, replyChars={}",
                                msgId, sessionId, lastStepFinishReason.get(), replyText.length());
                    }
                    sessionResultTool.save(msgId, finalContent, null,
                            SessionMessageStatusEnum.SUCCESS.getCode(), endedAt);
                }
            }
        } catch (Throwable e) {
            // 消息终态写入失败时也要继续下发 done，避免前端占位永远停留在运行中
            logger.error("Chat 消息终态写入失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }
        try {
            sessionStateTool.settle(sessionId, cancelled ? SessionStatusEnum.ABORTED
                    : (failure != null ? SessionStatusEnum.FAILED : SessionStatusEnum.COMPLETED));
        } catch (Throwable e) {
            logger.error("Chat 会话状态结算失败, sessionId={}, err={}", sessionId, e.getMessage(), e);
        }

        // 9、下发会话状态与终态，避免客户端 SSE 阻塞等待
        try {
            appendResult(msgId, ChatStreamEventEnum.SESSION.getCode(), sessionEventData(sessionId));
            if (failure != null && !cancelled) {
                appendResult(msgId, ChatStreamEventEnum.ERROR.getCode(), failureMessage);
            }
            appendResult(msgId, ChatStreamEventEnum.DONE.getCode(), "");
        } catch (Throwable e) {
            logger.error("Chat 终态结果流写入失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }
        ackTask(record.getId());
    }

    /**
     * 失败尝试收尾：关闭未完成的模型步骤与工具事件，清理运行时工具进程
     *
     * 收尾异常只记录，不阻断后续重试与终态写入。
     */
    private void closeFailedAttempt(long sessionId,
                                    long msgId,
                                    RunContext context,
                                    StepBuffer failedStep,
                                    Map<String, ToolRef> toolRefs) {
        boolean cancelled = context.cancelled().get();
        try {
            if (failedStep != null) {
                sessionEventTool.finishModel(failedStep.eventId,
                        modelLlmData(context.requestTrace().get(), failedStep.thinking.toString(),
                                modelResponse(failedStep.thinking.toString(), failedStep.content.toString(), null)),
                        null, stepDuration(failedStep, System.currentTimeMillis() - failedStep.startedAt),
                        cancelled ? SessionEventStatusEnum.ABORTED.getCode()
                                : SessionEventStatusEnum.ERROR.getCode());
                sessionStateTool.applyWatermark(sessionId, failedStep.eventId);
            }
            sessionEventTool.finishByMessageIds(List.of(msgId), SessionEventStatusEnum.ABORTED.getCode());
        } catch (Throwable e) {
            logger.error("Chat 失败尝试事件收尾异常, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }

        /* 清理本次尝试的运行时工具与进程，下一次尝试重新装配 */
        toolRefs.clear();
        try {
            SkillShellTracker failedShell = context.shellTracker().getAndSet(null);
            if (failedShell != null) {
                failedShell.cancel();
            }
        } catch (Throwable e) {
            logger.error("Chat 失败尝试工具进程清理异常, msgId={}, err={}", msgId, e.getMessage());
        }
    }

    /**
     * 追加重试提示：落 retry 事件（供观测）并按 retry 事件实时下发
     *
     * 写入失败只记录，不影响重试。
     */
    private void appendRetryNotice(long sessionId, long msgId, int stepNo, int failures, Throwable failure) {
        try {
            String retryNotice = I18nUtil.getString("chat_retry_notice")
                    .replace("{0}", String.valueOf(failures))
                    .replace("{1}", failure.getMessage() != null ? failure.getMessage() : failure.toString());
            long retryEventId = sessionEventTool.appendRetry(sessionId, msgId, stepNo, retryNotice);
            sessionStateTool.applyWatermark(sessionId, retryEventId);
            appendResult(msgId, ChatStreamEventEnum.RETRY.getCode(), noticeData(retryEventId, stepNo, retryNotice));
        } catch (Throwable e) {
            logger.warn("Chat 重试提示写入失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage());
        }
    }

    // ==================== 任务结果队列操作（Redis Stream） ====================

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
        if (ChatStreamEventEnum.DONE.getCode().equals(type) || ChatStreamEventEnum.ERROR.getCode().equals(type)) {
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
        sendEvent(emitter, ChatStreamEventEnum.STREAM.getCode(), String.valueOf(msgId), null, cancelled);
        String sessionData = sessionEventDataByMessage(msgId);
        if (sessionData != null) {
            sendEvent(emitter, ChatStreamEventEnum.SESSION.getCode(), sessionData, null, cancelled);
        }

        // 4、循环读取结果流并转发 SSE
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
                sendEvent(emitter, ChatStreamEventEnum.PING.getCode(), "ping", null, cancelled);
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
                if (ChatStreamEventEnum.DONE.getCode().equals(type) || ChatStreamEventEnum.ERROR.getCode().equals(type)) {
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
            emitter.send(SseEmitter.event().name(ChatStreamEventEnum.ERROR.getCode()).data(msg == null ? "生成失败" : msg));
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
     * 会话状态事件数据（按会话ID）
     */
    private String sessionEventData(long sessionId) {
        Session session = sessionMapper.load(sessionId);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("sessionId", sessionId);
        data.put("status", session == null ? SessionStatusEnum.IDLE.getCode() : session.getStatus());
        return GSON.toJson(data);
    }

    /**
     * 会话状态事件数据（按消息ID反查会话）
     */
    private String sessionEventDataByMessage(long msgId) {
        SessionMessage message = sessionMessageMapper.load(msgId);
        return message == null ? null : sessionEventData(message.getSessionId());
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
                                         ModelStepListener onModelStep,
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
        if (!ModelTypeEnum.isChat(runtime.getModelType())) {
            throw new IllegalStateException("所选模型不是对话模型");
        }
        // 上下文窗口来自供应商模型配置：写入会话快照，供会话观测计算占用比例
        sessionStateTool.applyContextWindow(sessionId, runtime.getContextWindow());

        // 2、装配生成上下文：

        // 2.1、历史消息（跳过未完成助手占位，去除重复注入的本轮提问）
        ContentTool.History history = contentTool.loadHistory(sessionId, msgId);

        // 2.2、会话与系统指令：访客标识作为工作区隔离维度（user_{visitorId}）
        Session session = sessionMapper.load(sessionId);
        String visitorId = session == null ? null : session.getVisitorId();
        String systemPrompt = contentTool.buildSystemPrompt(agent, session);
        /* 模型请求快照：随事件落库，供会话轨迹查看请求与响应 */
        context.requestTrace().set(buildRequestTrace(runtime, systemPrompt, history, content));

        // 2.3、工具装配：MCP 工具 + Skill 工具（无技能时不注册）+ 按 Agent 开关装配的文件/终端工具
        SkillShellTracker shellTracker = runtimeToolFactory.newShellTracker(agent.getSpaceId(), agent.getId(), visitorId);
        context.shellTracker().set(shellTracker);
        // 竞争兜底：跟踪器登记前已被终止，立即回收
        if (context.cancelled().get()) {
            shellTracker.cancel();
        }
        List<ToolBinding> tools = toolAssemblyTool.build(agent, shellTracker, visitorId);
        // 上下文分项估算：系统提示词与工具定义按字符估算，历史消息与当前提问归入会话消息
        sessionStateTool.applyContextBreakdown(sessionId, estimateTokens(systemPrompt),
                tools.size() * TOOL_DEFINITION_TOKENS_ESTIMATE,
                estimateTokens(joinMessages(history, content)));

        // 2.4、RAG Advisor 装配：降级提示作为 notice 事件实时下发，并并入最终思考文本，保证刷新后一致
        ContentTool.Advisors contentAdvisors = contentTool.buildAdvisors(agent);
        for (String notice : contentAdvisors.notices()) {
            long eventId = sessionEventTool.appendNotice(sessionId, msgId, 0, notice);
            sessionStateTool.applyWatermark(sessionId, eventId);
            appendResult(msgId, ChatStreamEventEnum.NOTICE.getCode(), noticeData(eventId, 0, notice));
        }

        // 3、harness 流式对话：增量回调写思考流与内容流，最终返回完整内容与思考文本
        try {
            return llmChatTool.chat(runtime, systemPrompt, history.roles(), history.contents(),
                    content, tools, contentAdvisors.advisors(), "xxl-ai-session-" + sessionId,
                    onThinking, onContent, onToolCall, onModelStep);
        } catch (Exception e) {
            // 补充供应商与模型上下文，避免只向用户暴露底层异常
            throw new IllegalStateException(describeFailure(agent, runtime, e), e);
        }
    }

    /**
     * 生成失败提示：补充供应商与模型上下文，API Key 缺失单独提示
     */
    private static String describeFailure(Agent agent, SupplierRuntime runtime, Throwable failure) {
        String reason = failure.getMessage() != null ? failure.getMessage() : failure.toString();
        String rootCause = rootCauseMessage(failure);
        if (rootCause != null && !rootCause.isBlank() && !rootCause.equals(reason)) {
            reason = reason + "（" + rootCause + "）";
        }
        String modelName = runtime.getModelName() != null ? runtime.getModelName() : agent.getModelName();
        String supplierName = runtime.getSupplierName() != null
                ? runtime.getSupplierName() : agent.getModelSupplierName();
        String lowerReason = reason.toLowerCase(Locale.ROOT);
        if (lowerReason.contains("api key") || lowerReason.contains("api_key") || lowerReason.contains("apikey")) {
            /* 文案占位：{0} 供应商、{1} 模型 */
            return I18nUtil.getString("chat_api_key_missing")
                    .replace("{0}", supplierName == null ? "" : supplierName)
                    .replace("{1}", modelName == null ? "" : modelName);
        }
        String detail = reason == null || reason.isBlank() ? "" : "：" + reason;
        return I18nUtil.getString("chat_call_failed")
                .replace("{0}", modelName == null ? "" : modelName)
                .replace("{1}", supplierName == null ? "" : supplierName)
                .replace("{2}", detail);
    }

    /**
     * 异常链最深原因：SDK 常把真实网络错误包成 Stream failed，这里补出根因
     */
    private static String rootCauseMessage(Throwable failure) {
        Throwable current = failure;
        String message = null;
        while (current != null) {
            if (current.getMessage() != null && !current.getMessage().isBlank()) {
                message = current.getMessage();
            }
            current = current.getCause();
        }
        return message;
    }

    /**
     * 模型请求快照：系统指令 + 历史消息 + 当前提问，随模型事件落库
     */
    private static String buildRequestTrace(SupplierRuntime runtime, String systemPrompt,
                                            ContentTool.History history, String content) {
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("systemPrompt", systemPrompt == null ? "" : systemPrompt);
        List<Map<String, String>> messages = new ArrayList<>();
        List<String> roles = history.roles();
        List<String> contents = history.contents();
        for (int i = 0; i < roles.size(); i++) {
            Map<String, String> message = new LinkedHashMap<>();
            message.put("role", roles.get(i));
            message.put("content", contents.get(i));
            messages.add(message);
        }
        Map<String, String> current = new LinkedHashMap<>();
        current.put("role", "user");
        current.put("content", content);
        messages.add(current);
        request.put("messages", messages);

        Map<String, Object> trace = new LinkedHashMap<>();
        trace.put("providerId", runtime.getSupplierId());
        trace.put("modelId", runtime.getModelName());
        trace.put("contextWindow", runtime.getContextWindow());
        trace.put("request", GSON.toJson(request));
        return GSON.toJson(trace);
    }

    /**
     * 模型事件 llm_data：请求快照 + reasoning + 完整响应
     */
    private static String modelLlmData(String requestTrace, String reasoning, String response) {
        JsonObject data = new JsonObject();
        if (requestTrace != null && !requestTrace.isBlank()) {
            try {
                data = JsonParser.parseString(requestTrace).getAsJsonObject();
            } catch (Exception ignored) {
                // 请求快照异常时至少保留响应
            }
        }
        data.addProperty("reasoning", reasoning == null ? "" : reasoning);
        data.addProperty("response", response == null ? "" : response);
        return GSON.toJson(data);
    }

    /**
     * 完整响应快照：正文 + 思考 + 结束原因（业务层可得的最高保真结构）
     */
    private static String modelResponse(String thinking, String content, String finishReason) {
        JsonObject data = new JsonObject();
        data.addProperty("role", "assistant");
        JsonArray blocks = new JsonArray();
        if (thinking != null && !thinking.isEmpty()) {
            JsonObject block = new JsonObject();
            block.addProperty("type", "thinking");
            block.addProperty("thinking", thinking);
            blocks.add(block);
        }
        if (content != null && !content.isEmpty()) {
            JsonObject block = new JsonObject();
            block.addProperty("type", "text");
            block.addProperty("text", content);
            blocks.add(block);
        }
        data.add("content", blocks);
        if (finishReason != null && !finishReason.isBlank()) {
            data.addProperty("finishReason", finishReason);
        }
        return GSON.toJson(data);
    }

    /**
     * 思考增量负载：携带模型事件标识，前端按事件渲染（与落库 model 事件 1:1）
     */
    private static String thinkingData(StepBuffer step, int stepNo, String delta) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("eventId", step == null ? 0 : step.eventId);
        data.put("stepNo", stepNo);
        data.put("delta", delta == null ? "" : delta);
        return GSON.toJson(data);
    }

    /**
     * 提示类事件负载：携带事件标识，前端按事件渲染（与落库 notice/retry 事件 1:1）
     */
    private static String noticeData(long eventId, int stepNo, String text) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("eventId", eventId);
        data.put("stepNo", stepNo);
        data.put("text", text == null ? "" : text);
        return GSON.toJson(data);
    }

    // ==================== 执行过程片段（思考 / 工具 / 正文，按发生顺序） ====================

    /**
     * 节流快照：文本流式期间按最小间隔回写已生成内容与步骤，提升生成进程异常时的可恢复性
     */
    private void snapshotIfDue(long msgId, long[] lastSnapshotAt,
                               AtomicReference<StepBuffer> currentStep,
                               AtomicReference<String> requestTrace) {
        long now = System.currentTimeMillis();
        if (now - lastSnapshotAt[0] < SNAPSHOT_INTERVAL_MILLIS) {
            return;
        }
        lastSnapshotAt[0] = now;
        StepBuffer step = currentStep.get();
        if (step != null) {
            /* 快照只写当前步骤正文：中间步骤的过程正文不进入消息正文 */
            sessionResultTool.snapshot(msgId, step.content.toString());
            sessionEventTool.snapshotModel(step.eventId,
                    modelLlmData(requestTrace.get(), step.thinking.toString(),
                            modelResponse(step.thinking.toString(), step.content.toString(), null)));
        }
    }

    /**
     * 会话消息文本：历史消息 + 当前提问，用于上下文消息分项估算
     */
    private static String joinMessages(ContentTool.History history, String content) {
        StringBuilder text = new StringBuilder();
        if (history.contents() != null) {
            for (String item : history.contents()) {
                if (item != null) {
                    text.append(item).append('\n');
                }
            }
        }
        if (content != null) {
            text.append(content);
        }
        return text.toString();
    }

    /**
     * Token 粗略估算：CJK 约 1 token/字，其余约 4 字符/token
     */
    private static int estimateTokens(String text) {
        if (text == null || text.isEmpty()) {
            return 0;
        }
        int cjk = 0;
        for (int i = 0; i < text.length(); i++) {
            char value = text.charAt(i);
            if ((value >= '\u3400' && value <= '\u9fff') || (value >= '\uF900' && value <= '\uFAFF')) {
                cjk++;
            }
        }
        return (int) Math.ceil(cjk + (text.length() - cjk) / 4.0);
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
                              AtomicBoolean cancelled,
                              AtomicReference<String> requestTrace) {
    }

    /**
     * 模型步骤耗时：工具轮次以工具开始时刻为模型响应结束；否则回退调用方给出的时长
     */
    private static long stepDuration(StepBuffer step, long fallback) {
        return step.endedAt != null
                ? Math.max(step.endedAt - step.startedAt, 0)
                : Math.max(fallback, 0);
    }

    /**
     * 当前模型步骤缓冲：事件 ID + 思考 / 正文（供节流快照）
     */
    private static final class StepBuffer {
        private final long eventId;
        private final StringBuilder thinking = new StringBuilder();
        private final StringBuilder content = new StringBuilder();
        private long startedAt = System.currentTimeMillis();
        private Long endedAt;

        private StepBuffer(long eventId) {
            this.eventId = eventId;
        }
    }

    /**
     * 工具调用引用：开始事件与事件 ID
     */
    private record ToolRef(long eventId, ToolCallEvent startEvent) {
    }

}
