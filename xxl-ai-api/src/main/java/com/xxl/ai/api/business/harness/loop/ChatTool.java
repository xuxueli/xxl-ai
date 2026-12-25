package com.xxl.ai.api.business.harness.loop;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.harness.content.AttachmentContentTool;
import com.xxl.ai.api.business.harness.content.ContentTool;
import com.xxl.ai.api.business.harness.model.LlmChatTool;
import com.xxl.ai.api.business.harness.model.ModelStepListener;
import com.xxl.ai.api.business.harness.runtime.RuntimePathTool;
import com.xxl.ai.api.business.harness.runtime.RuntimeToolFactory;
import com.xxl.ai.api.business.harness.runtime.SkillShellTracker;
import com.xxl.ai.api.business.harness.session.SessionTool;
import com.xxl.ai.api.business.harness.tool.ToolAssemblyTool;
import com.xxl.ai.api.business.harness.tool.ToolBinding;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.adaptor.SessionAttachmentAdaptor;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.business.supplier.enums.ModelTagEnum;
import com.xxl.ai.api.business.supplier.enums.ModelTypeEnum;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.ai.api.business.supplier.service.SupplierService;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.concurrent.CyclicThread;
import com.xxl.tool.id.UUIDTool;
import com.xxl.tool.response.Response;
import org.springframework.data.redis.connection.stream.MapRecord;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 对话流工具（harness 运行时）：对话流的「发送/续传入口 + 生成任务worker + 重试与终态收尾」等编排
 *
 * 处理逻辑：
 *
 *
 * <pre>
 *     1、submit 生成：
 *          - 用户请求：ChatServiceImpl#send → ChatTool#submit → ChatTaskQueueTool#addTask【T1】
 *     2、monitor 续传：
 *          - 用户请求：ChatServiceImpl#send|resume → ChatTool#monitor → ChatSseMessageQueueTool#monitorMessage【M1】
 *     3、consume 消费：
 *          - 消费线程：ChatTaskQueueTool#consumeTask【T2】 → ChatTool#handleTask → LlmChatTool#chat
 *              → onThinking/onContent/onToolCall/onModelStep 回调 → ChatSseMessageQueueTool#writeMessage【M2】
 *     4、cancelTask 终止：
 *          - 用户请求：ChatServiceImpl#stop → ChatTool#cancelTask → RunContext.cancelled
 *              → ChatSseMessageQueueTool（补发 session/done）【M3】
 * </pre>
 *
 * @author xxl-ai 2026-09-19
 */
@Component
public class ChatTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ChatTool.class);


    /** 数据快照最小间隔（毫秒）：文本流式期间节流回写，兼顾恢复能力与写库压力 */
    private static final long SNAPSHOT_INTERVAL_MILLIS = 3000;
    /** 连续失败上限：连续失败达到该次数后终止本轮（首次 + 最多 4 次重试） */
    private static final int MAX_CONSECUTIVE_FAILURES = 5;
    /** 重试间隔（毫秒） */
    private static final long RETRY_DELAY_MILLIS = 3000;
    /** 终止感知间隔（毫秒）：定期比对 DB 状态，感知其它节点发起的终止 */
    private static final long CANCEL_CHECK_MILLIS = 5000;
    /** 单个工具定义 token 的粗略估算值（仅用于会话观测分项展示） */
    private static final int TOOL_DEFINITION_TOKENS_ESTIMATE = 300;

    @Resource
    private ChatTaskQueueTool chatTaskQueueTool;
    @Resource
    private ChatSseMessageQueueTool chatSseMessageQueueTool;
    @Resource
    private ChatAliveTool chatAliveTool;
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
    private RuntimePathTool runtimePathTool;
    @Resource
    private SessionTool sessionTool;

    /** 单节点 任务worker 线程数 */
    @Value("${xxl-ai.chat.worker.count}")
    private int workerCount;

    /** 进行中的生成上下文（sessionId → 运行上下文），供会话终止定位生成线程与工具进程 */
    private final Map<Long, RunContext> runContexts = new ConcurrentHashMap<>();

    /** 实例标识（消费名按实例+序号隔离） */
    private final String instanceId = UUIDTool.getSimpleUUID();
    private volatile boolean running = false;
    private final List<Thread> workers = new ArrayList<>();

    /** 终止感知线程：定期比对 DB 消息状态，感知其它节点发起的终止 */
    private CyclicThread cancelWatcher;

    // ==================== 生命周期（启动 / 停止） ====================

    /**
     * 启动：
     *  - 用 SmartLifecycle 而非 @PostConstruct：worker 依赖其他 Bean 与 Redis，须待容器刷新完成后再启动。
     *  - 拉起消费线程（实例标识 + 序号作为消费者名）与终止感知线程；遗留运行态不做启动全量恢复，由任务回收与超时兜底。
     */
    @Override
    public void start() {

        // 1、建 SSE 转发线程池
        chatSseMessageQueueTool.startup();

        // 2.1、初始化任务消费组（幂等）
        chatTaskQueueTool.initGroup();

        // 2.2、任务消费线程启动：拉起 workerCount 个任务消费线程（守护线程，跨节点竞争消费）
        /* 先置运行标记再起线程：consumeTask 以 running 作为循环条件，否则线程可能启动即退出 */
        running = true;
        for (int i = 0; i < workerCount; i++) {
            String consumer = "worker-" + instanceId + "-" + i;
            Thread thread = new Thread(
                    () -> chatTaskQueueTool.consumeTask(consumer, () -> running, this::handleTask),
                    consumer);
            thread.setDaemon(true);
            workers.add(thread);
            thread.start();
        }

        // 3、拉起终止感知线程：跨节点终止通过 DB 状态传递，本地按消息 ID 比对后终止对应运行上下文
        cancelWatcher = new CyclicThread("xxl-ai-chat-cancel-watch", true, this::checkCancelled, CANCEL_CHECK_MILLIS);
        cancelWatcher.start();

        logger.info("Chat worker 启动完成, instanceId={}, count={}", instanceId, workerCount);
    }

    /**
     * 停止
     */
    @Override
    public void stop() {
        running = false;

        // 1、停止终止感知线程，避免关闭过程中继续扫描
        if (cancelWatcher != null) {
            cancelWatcher.stop();
        }

        // 2、任务消费线程退出：每线程最多等待 3s，最后关闭 SSE 转发线程池
        for (Thread worker : workers) {
            try {
                worker.join(3000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        workers.clear();

        // 3、关闭 SSE 转发线程池
        chatSseMessageQueueTool.shutdown();
        logger.info("Chat worker 已停止, instanceId={}", instanceId);
    }

    /**
     * 返回 worker 运行状态（SmartLifecycle 约定）
     */
    @Override
    public boolean isRunning() {
        return running;
    }

    // ==================== 业务入口操作：发送、续传、取消、错误 ====================

    /**
     * 发送会话：
     *
     * 处理逻辑：
     *  - 投递会话任务：【1/3：user -> chatTaskQueueTool#addTask 】`
     *  - 异步投递处理
     *
     */
    public void submit(long msgId, long agentId, long sessionId, String content) {
        // 投递前预写存活心跳：保证 happens-before Worker 消费与 SSE 转发首检，消除排队期/并发抢跑误杀窗口
        chatAliveTool.markAlive(msgId);
        try {
            chatTaskQueueTool.addTask(msgId, agentId, sessionId, content);
        } catch (RuntimeException e) {
            chatAliveTool.clearAlive(msgId);
            throw e;
        }
    }

    /**
     * 续传会话：
     *
     * 处理逻辑：
     *  - 续传会话任务：【2/3：user -> ChatSseMessageQueueTool#monitorMessage 】`
     *
     * @param msgId 助手消息主键（结果流标识）
     * @param lastEventId 上次接收到的事件 ID，用于续传
     */
    public SseEmitter monitor(long msgId, String lastEventId) {
        return chatSseMessageQueueTool.monitorMessage(msgId, lastEventId);
    }

    /**
     * 发送错误会话：
     *
     * 处理逻辑：
     *  - 直接写入 SSE 结果流 error 事件，避免前端永远停留在「运行中」
     */
    public SseEmitter submitError(String message) {
        return chatSseMessageQueueTool.errorMessage(message);
    }

    /**
     * 终止会话任务：
     *
     * 处理逻辑：
     *  - 本节点有在途生成：置取消标记 → 中断生成线程 → 回收工具进程，终态由 handleTask 收尾；
     *  - 本节点无在途生成（排队中 / 跨节点）：直接把该会话仍在 running 的消息置为 aborted，
     *    并补发 session/done，避免排队任务继续生成、前端等满 SSE 超时。
     *
     * @return 本节点是否存在在途生成
     */
    public boolean cancelTask(long sessionId) {

        // 1、终止本地运行：
        RunContext context = runContexts.get(sessionId);
        if (context != null) {
            // 若有在途生成，置取消标记 → 中断生成线程 → 回收工具进程
            terminateSession(sessionId, context, "本地主动终止");
        }

        // 2、Session数据终止：
        boolean marked = false;
        try {
            for (SessionMessage msg : sessionMessageMapper.listBySessionId(sessionId)) {
                // 幂等过滤
                if (!SessionMessageStatusEnum.RUNNING.getCode().equals(msg.getStatus())) {
                    continue;
                }
                sessionTool.updateMessageStatus(msg.getId(), SessionMessageStatusEnum.ABORTED.getCode(), new Date());
                marked = true;
                // 非本地运行：补 session/done，立即结束前端等待
                if (context == null) {
                    chatSseMessageQueueTool.writeMessage(msg.getId(), ChatEventEnum.SESSION.getCode(),
                            chatSseMessageQueueTool.sessionData(sessionId));
                    chatSseMessageQueueTool.writeMessage(msg.getId(), ChatEventEnum.DONE.getCode(), "");
                }
            }
            // 本地有在途生成，会话终态为 aborted
            if (marked) {
                sessionTool.finishSession(sessionId, SessionStatusEnum.ABORTED);
            }
        } catch (Exception e) {
            // 终止以中断为主，状态兜底失败不阻断接口返回；残留 running 由超时收尾处理
            logger.warn("终止会话状态置位失败, sessionId={}, err={}", sessionId, e.getMessage());
        }
        return context != null;
    }


    /**
     * 终止本地运行上下文：置取消标记 → 中断生成线程 → 回收工具进程
     *
     * 重复触发幂等（取消标记 CAS），便于本地终止与 DB 状态感知共用同一路径。
     */
    private void terminateSession(long sessionId, RunContext context, String reason) {
        if (!context.cancelled().compareAndSet(false, true)) {
            return;
        }
        logger.info("终止会话生成, sessionId={}, msgId={}, reason={}", sessionId, context.messageId(), reason);
        // 先中断生成线程（打断流式阻塞读），再回收进程：
        // 进程回收逐个句柄最多等待 5s，若放在中断之前，迟到的中断可能落到 worker 复用的下一条会话任务上
        context.thread().interrupt();
        SkillShellTracker shellTracker = context.shellTracker().get();
        if (shellTracker != null) {
            shellTracker.cancel();
        }
    }

    /**
     * 终止感知：定期比对本地运行上下文对应消息的 DB 状态，已被其它节点终止时同步终止本地生成
     */
    private void checkCancelled() {
        for (Map.Entry<Long, RunContext> entry : runContexts.entrySet()) {
            RunContext context = entry.getValue();
            if (context.cancelled().get()) {
                continue;
            }
            try {
                SessionMessage message = sessionMessageMapper.load(context.messageId());
                if (message != null && SessionMessageStatusEnum.RUNNING.getCode().equals(message.getStatus())) {
                    continue;
                }
                // 上下文已被收尾线程移除 / 替换：跳过，避免迟到中断落到复用的 worker 线程
                if (runContexts.get(entry.getKey()) != context) {
                    continue;
                }
                terminateSession(entry.getKey(), context, "DB 状态已终止");
            } catch (Exception e) {
                // 单条感知失败不影响其它会话，下一轮重试
                logger.warn("终止感知失败, sessionId={}, msgId={}, err={}", entry.getKey(), context.messageId(), e.getMessage());
            }
        }
    }

    // ==================== 会话消费操作：对话Queue消费 + LLM处理 + 结果Queue写入 ====================

    /**
     * 消费单条任务：解析 → 生成（增量写结果流）→ 回填消息 → 写终态 → 确认
     *
     *  - 成功回填 status=1（命中输出长度上限为 status=4）；失败回填 status=2、人工终止回填 status=3（终止只置状态，不追加提示事件），
     *  - 失败写 {@code error} 终态；无论成败都写 {@code done} 终态并 XACK。bootstrap 记录无 msgId，直接确认丢弃。
     */
    private void handleTask(MapRecord<String, Object, Object> record) {

        // 1、解析任务参数
        Map<Object, Object> fields = record.getValue();
        long msgId = parseLong(fields.get("msgId"));
        if (msgId <= 0) {
            chatTaskQueueTool.ackTask(record.getId());
            return;
        }
        long sessionId = parseLong(fields.get("sessionId"));
        long agentId = parseLong(fields.get("agentId"));
        String content = str(fields.get("content"));

        // 2、幂等校验：任务重复投递 / 未 ACK 回收认领时，仅处理仍在生成中的助手消息
        SessionMessage taskMessage = sessionMessageMapper.load(msgId);
        if (taskMessage == null
                || !SessionMessageStatusEnum.RUNNING.getCode().equals(taskMessage.getStatus())) {
            chatTaskQueueTool.ackTask(record.getId());
            return;
        }

        // 3、标记任务活跃（过程事件持续续期），随后登记运行上下文（供终止定位生成线程与工具进程）
        chatAliveTool.markAlive(msgId);
        RunContext context = new RunContext(msgId, Thread.currentThread(), new AtomicReference<>(),
                new AtomicBoolean(), new AtomicReference<>());
        runContexts.put(sessionId, context);

        // 4、累积增量：思考过程与回复内容；按发生顺序记录执行过程片段（思考/工具/正文）
        StringBuilder replyText = new StringBuilder();
        AtomicReference<String> lastStepContent = new AtomicReference<>("");
        AtomicReference<String> lastStepFinishReason = new AtomicReference<>("");
        AtomicInteger stepNo = new AtomicInteger(0);
        AtomicReference<StepBuffer> currentStep = new AtomicReference<>();
        /* 上一轮结束（工具执行完成 / 上一步骤收尾）时刻：工具轮次的模型请求起点 */
        long[] lastBoundaryAt = {System.currentTimeMillis()};
        Map<String, ToolRef> toolRefs = new HashMap<>();
        long[] lastSnapshotAt = {System.currentTimeMillis()};

        // 4.1、增量回调：思考
        java.util.function.Consumer<String> onThinking = delta -> {
            StepBuffer step = currentStep.get();
            if (step != null) {
                step.thinking.append(delta);
            }
            chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.THINKING.getCode(), ChatEventCodec.thinkingData(step == null ? 0 : step.eventId, stepNo.get(), delta));
            snapshotIfDue(msgId, lastSnapshotAt, currentStep);
        };
        // 4.2、增量回调：正文
        java.util.function.Consumer<String> onContent = delta -> {
            StepBuffer step = currentStep.get();
            if (step != null) {
                step.content.append(delta);
            }
            replyText.append(delta);
            chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.MESSAGE.getCode(), delta);
            snapshotIfDue(msgId, lastSnapshotAt, currentStep);
        };
        // 4.3、增量回调：模型步骤（思考/正文/工具）生命周期
        ModelStepListener onModelStep = new ModelStepListener() {
            @Override
            public void onStepStart() {
                /* 工具轮次已在 onToolCall 开启步骤：复用，不重复开步 */
                if (currentStep.get() != null) {
                    return;
                }
                int step = stepNo.incrementAndGet();
                /* 步骤开启时固定本次请求快照：后续步骤/重试的新请求不会覆盖当前步骤 */
                String requestTrace = context.requestTrace().get();
                long eventId = sessionTool.startModelEvent(sessionId, msgId, step,
                        ChatEventCodec.modelLlmData(requestTrace,
                                "",
                                ChatEventCodec.modelResponse("", "", null, null)
                        )
                );
                currentStep.set(new StepBuffer(eventId, requestTrace));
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
                sessionTool.finishModelEvent(step.eventId,
                        ChatEventCodec.modelLlmData(step.requestTrace,
                                modelStep.thinking(),
                                ChatEventCodec.modelResponse(modelStep.thinking(), responseText, modelStep.toolCalls(), modelStep.finishReason())
                        ),
                        modelStep.usage(),
                        duration,
                        status);
                sessionTool.applySessionModelEvent(sessionId, step.eventId, modelStep.usage(), duration);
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
                sessionTool.finishModelEvent(step.eventId,
                        ChatEventCodec.modelLlmData(step.requestTrace,
                                modelStep.thinking(),
                                ChatEventCodec.modelResponse(modelStep.thinking(), modelStep.content(), modelStep.toolCalls(), modelStep.finishReason())
                        ),
                        modelStep.usage(), duration, status);
                sessionTool.applySessionModelEvent(sessionId, step.eventId, modelStep.usage(), duration);
                lastBoundaryAt[0] = System.currentTimeMillis();
            }
        };
        // 4.4、增量回调：工具调用生命周期
        ToolCallListener onToolCall = event -> {
            if (ToolCallEvent.STATUS_RUNNING.equals(event.status())) {
                /* 工具轮次无正文时也先开启模型步骤：工具归属于发起它的模型请求，避免空步骤 */
                if (currentStep.get() == null) {
                    onModelStep.onStepStart();
                    StepBuffer opened = currentStep.get();
                    if (opened != null) {
                        /* 该轮模型请求起点为上一次工具结束 / 上一步骤收尾时刻 */
                        opened.startedAt = lastBoundaryAt[0];
                    }
                }
                /* 工具开始执行即模型响应结束：步骤耗时只统计模型请求；知识库检索发生在模型请求前，不截断步骤 */
                StepBuffer step = currentStep.get();
                if (step != null && step.endedAt == null && !ToolCallEvent.SOURCE_RAG.equals(event.source())) {
                    step.endedAt = System.currentTimeMillis();
                }
                long eventId = sessionTool.startToolEvent(sessionId, msgId, stepNo.get(), event);
                toolRefs.put(event.id(), new ToolRef(eventId, event));
            } else {
                ToolRef ref = toolRefs.remove(event.id());
                if (ref != null) {
                    sessionTool.finishToolEvent(ref.eventId, ref.startEvent, event);
                    sessionTool.applySessionToolEvent(sessionId, ref.eventId, event.durationMs());
                }
                lastBoundaryAt[0] = System.currentTimeMillis();
            }
            chatSseMessageQueueTool.writeMessage(msgId,
                    ChatEventEnum.TOOL.getCode(),
                    ChatEventCodec.toolEventData(stepNo.get(), event));
        };

        // 4.5、本轮输入与回调分组，供每次重试复用
        TurnInput turnInput = new TurnInput(msgId, agentId, sessionId, content);
        LlmChatTool.ChatCallbacks chatCallbacks = new LlmChatTool.ChatCallbacks(
                onThinking, onContent, onToolCall, onModelStep);

        // 5、执行生成：连续失败 5 次才终止，期间每次失败记录提示并自动重试
        LlmChatTool.ChatText chatText = null;
        Throwable failure = null;
        int failures = 0;
        while (true) {
            int attemptStart = replyText.length();
            /* 每次尝试重置步骤状态：失败尝试可能只开启了模型步骤、未走 onStepError */
            currentStep.set(null);
            context.requestTrace().set(null);
            lastBoundaryAt[0] = System.currentTimeMillis();
            try {
                chatText = llmChat(turnInput, chatCallbacks, context);
                failure = null;
                break;
            } catch (Throwable e) {
                failure = e;
                failures++;
                /* 失败尝试的正文只保留在事件中，不进入最终消息正文 */
                replyText.setLength(attemptStart);
                /* 用户终止：中断仅用于打断阻塞，收尾写库前清除中断标记，避免后续 IO 再次被中断 */
                if (context.cancelled().get()) {
                    Thread.interrupted();
                }
                /* 收尾本次尝试并清理运行时工具进程；收尾异常不阻断后续重试与终态 */
                closeFailedAttempt(turnInput, context, currentStep.getAndSet(null), toolRefs);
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
                sessionTool.finishModelEvent(unfinished.eventId,
                        ChatEventCodec.modelLlmData(unfinished.requestTrace,
                                unfinished.thinking.toString(),
                                ChatEventCodec.modelResponse(unfinished.thinking.toString(), unfinished.content.toString(), null, null)
                        ),
                        null, unfinishedDuration, stepStatus);
                if (!cancelled) {
                    sessionTool.applySessionWatermark(sessionId, unfinished.eventId);
                }
                /* 未完成步骤即为本轮最后一步：正文以其已产生内容为准（通常为空） */
                lastStepContent.set(unfinished.content.toString());
            }
            sessionTool.finishEventsByMessageIds(List.of(msgId), SessionEventStatusEnum.ABORTED.getCode());
        } catch (Throwable e) {
            // 事件收尾失败不阻断消息终态与 SSE；否则客户端会永远等待 done
            logger.error("Chat 事件收尾失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }

        // 8、写终态：消息与提示事件为关键写入，会话指标/状态失败只记录日志
        Date endedAt = new Date();
        try {
            if (cancelled) {
                /* 用户主动终止：只置消息状态，不写提示事件、不回写指标 */
                sessionTool.updateMessageStatus(msgId, SessionMessageStatusEnum.ABORTED.getCode(), endedAt);
            } else if (failure != null) {
                logger.error("Chat 生成失败, msgId={}, sessionId={}, err={}", msgId, sessionId, failureMessage, failure);
                /* 终态失败文案已由 chat_retry_final 生成（含 [异常] 前缀），不再套一层通用失败提示 */
                long eventId = sessionTool.appendErrorEvent(sessionId, msgId, stepNo.get(), failureMessage);
                sessionTool.applySessionWatermark(sessionId, eventId);
                sessionTool.saveMessage(msgId, replyText.toString(), failureMessage,
                        SessionMessageStatusEnum.ERROR.getCode(), endedAt);
            } else {
                if (chatText != null && chatText.truncated()) {
                    /* 传输中断：正文只取最后一步已产生的半截内容，截断提示落 error 字段 */
                    String truncatedNotice = I18nUtil.getString("chat_truncated_notice");
                    long eventId = sessionTool.appendNoticeEvent(sessionId, msgId, stepNo.get(), truncatedNotice);
                    sessionTool.applySessionWatermark(sessionId, eventId);
                    sessionTool.saveMessage(msgId, lastStepContent.get(), truncatedNotice,
                            SessionMessageStatusEnum.TRUNCATED.getCode(), endedAt);
                } else {
                    /* 最终消息只取最后一次模型步骤的正文：过程正文留在 model 事件中，不回退整轮 */
                    String finalContent = lastStepContent.get();
                    if (finalContent == null || finalContent.isEmpty()) {
                        logger.warn("Chat 本轮未生成最终正文, msgId={}, sessionId={}, finishReason={}, replyChars={}",
                                msgId, sessionId, lastStepFinishReason.get(), replyText.length());
                    }
                    sessionTool.saveMessage(msgId, finalContent, null,
                            SessionMessageStatusEnum.SUCCESS.getCode(), endedAt);
                }
            }
        } catch (Throwable e) {
            // 消息终态写入失败时也要继续下发 done，避免前端占位永远停留在运行中
            logger.error("Chat 消息终态写入失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }
        try {
            sessionTool.finishSession(sessionId, cancelled ? SessionStatusEnum.ABORTED
                    : (failure != null ? SessionStatusEnum.FAILED : SessionStatusEnum.COMPLETED));
        } catch (Throwable e) {
            logger.error("Chat 会话状态收尾失败, sessionId={}, err={}", sessionId, e.getMessage(), e);
        }

        // 9、下发会话状态与终态，避免客户端 SSE 阻塞等待
        try {
            chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.SESSION.getCode(), chatSseMessageQueueTool.sessionData(sessionId));
            if (failure != null && !cancelled) {
                chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.ERROR.getCode(), failureMessage);
            }
            chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.DONE.getCode(), "");
        } catch (Throwable e) {
            logger.error("Chat 终态结果流写入失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage(), e);
        }
        chatTaskQueueTool.ackTask(record.getId());
    }

    /**
     * 失败尝试收尾：关闭未完成的模型步骤与工具事件，清理运行时工具进程
     *
     * 收尾异常只记录，不阻断后续重试与终态写入。
     */
    private void closeFailedAttempt(TurnInput input,
                                    RunContext context,
                                    StepBuffer failedStep,
                                    Map<String, ToolRef> toolRefs) {
        long sessionId = input.sessionId();
        long msgId = input.msgId();
        boolean cancelled = context.cancelled().get();
        try {
            if (failedStep != null) {
                sessionTool.finishModelEvent(failedStep.eventId,
                        ChatEventCodec.modelLlmData(failedStep.requestTrace,
                                failedStep.thinking.toString(),
                                ChatEventCodec.modelResponse(failedStep.thinking.toString(), failedStep.content.toString(), null, null)
                        ),
                        null, stepDuration(failedStep, System.currentTimeMillis() - failedStep.startedAt),
                        cancelled ? SessionEventStatusEnum.ABORTED.getCode()
                                : SessionEventStatusEnum.ERROR.getCode());
                if (!cancelled) {
                    sessionTool.applySessionWatermark(sessionId, failedStep.eventId);
                }
            }
            sessionTool.finishEventsByMessageIds(List.of(msgId), SessionEventStatusEnum.ABORTED.getCode());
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
            long retryEventId = sessionTool.appendRetryEvent(sessionId, msgId, stepNo, retryNotice);
            sessionTool.applySessionWatermark(sessionId, retryEventId);
            chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.RETRY.getCode(), ChatEventCodec.noticeData(retryEventId, stepNo, retryNotice));
        } catch (Throwable e) {
            logger.warn("Chat 重试提示写入失败, msgId={}, sessionId={}, err={}", msgId, sessionId, e.getMessage());
        }
    }

    // ==================== LLM 流式交互 ====================

    /**
     * LLM 流式交互：增量回调写思考流与内容流，最终返回完整内容与思考文本
     *
     * @param input     本轮输入（助手消息、Agent、会话与用户原始内容）
     * @param chatCallbacks 思考 / 内容 / 工具 / 模型步骤回调
     * @param context   运行上下文
     * @return 完整内容与思考文本
     * @throws Exception 异常
     */
    private LlmChatTool.ChatText llmChat(TurnInput input,
                                         LlmChatTool.ChatCallbacks chatCallbacks,
                                         RunContext context) throws Exception {

        long msgId = input.msgId();
        long agentId = input.agentId();
        long sessionId = input.sessionId();
        String content = input.content();
        java.util.function.Consumer<String> onThinking = chatCallbacks.onThinking();
        java.util.function.Consumer<String> onContent = chatCallbacks.onContent();
        ToolCallListener onToolCall = chatCallbacks.onToolCall();
        ModelStepListener onModelStep = chatCallbacks.onModelStep();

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
        sessionTool.applySessionContextWindow(sessionId, runtime.getContextWindow());

        // 2、装配生成上下文：

        // 2.1、会话与当前用户消息：访客标识作为工作区隔离维度（user_{visitorId}），按模型多模态能力装配附件
        Session session = sessionMapper.load(sessionId);
        String visitorId = session == null ? null : session.getVisitorId();
        boolean multimodal = ModelTagEnum.isMultimodal(runtime.getTags());
        Path workspace = runtimePathTool.workspace(agent.getSpaceId(), agent.getId(), visitorId);
        SessionMessage assistantMessage = sessionMessageMapper.load(msgId);
        long userMessageId = assistantMessage == null ? 0 : assistantMessage.getParentMessageId();
        SessionMessage userMessage = userMessageId > 0 ? sessionMessageMapper.load(userMessageId) : null;
        String currentText = userMessage != null ? userMessage.getContent() : content;
        List<SessionAttachmentDTO> currentAttachments = userMessage == null
                ? List.of() : SessionAttachmentAdaptor.parse(userMessage.getAttachmentsJson());
        AttachmentContentTool.AttachmentPrompt currentPrompt = contentTool.buildUserPrompt(
                currentText, currentAttachments, workspace, multimodal);

        // 2.2、历史消息（跳过未完成助手占位，去除重复注入的本轮提问）：按当前模型多模态能力恢复图片
        ContentTool.History history = contentTool.loadHistory(sessionId, msgId, workspace, multimodal);

        // 2.3、系统指令：访客标识作为工作区隔离维度（user_{visitorId}）
        String systemPrompt = contentTool.buildSystemPrompt(agent, session);

        // 2.4、工具装配：MCP 工具 + Skill 工具（无技能时不注册）+ 按 Agent 开关与资源权限装配的文件/终端工具
        SkillShellTracker shellTracker = runtimeToolFactory.newShellTracker(agent, visitorId);
        context.shellTracker().set(shellTracker);
        // 竞争兜底：跟踪器登记前已被终止，立即回收
        if (context.cancelled().get()) {
            shellTracker.cancel();
        }
        List<ToolBinding> tools = toolAssemblyTool.build(agent, shellTracker, visitorId);
        // 上下文分项估算：系统提示词与工具定义按字符估算，历史消息与当前提问归入会话消息
        sessionTool.applySessionContextBreakdown(sessionId, estimateTokens(systemPrompt),
                tools.size() * TOOL_DEFINITION_TOKENS_ESTIMATE,
                estimateTokens(joinMessages(history, currentPrompt.text())));

        // 2.5、RAG Advisor 装配：降级提示作为 notice 事件实时下发，并并入最终思考文本，保证刷新后一致
        ContentTool.Advisors ragAdvisors = contentTool.buildRagAdvisors(agent, onToolCall);
        for (String notice : ragAdvisors.notices()) {
            long eventId = sessionTool.appendNoticeEvent(sessionId, msgId, 0, notice);
            sessionTool.applySessionWatermark(sessionId, eventId);
            chatSseMessageQueueTool.writeMessage(msgId, ChatEventEnum.NOTICE.getCode(), ChatEventCodec.noticeData(eventId, 0, notice));
        }

        // 3、harness 流式对话：增量回调写思考流与内容流，请求快照在每次真实模型请求前更新，最终返回完整内容与思考文本
        ModelStepListener traceListener = new ModelStepListener() {
            @Override
            public void onModelRequest(List<ModelRequestMessage> messages) {
                context.requestTrace().set(ChatEventCodec.buildRequestTrace(runtime, messages));
                onModelStep.onModelRequest(messages);
            }

            @Override
            public void onStepStart() {
                onModelStep.onStepStart();
            }

            @Override
            public void onStepEnd(ModelStep step) {
                onModelStep.onStepEnd(step);
            }

            @Override
            public void onStepError(ModelStep step) {
                onModelStep.onStepError(step);
            }
        };
        LlmChatTool.ChatRequest chatRequest = new LlmChatTool.ChatRequest(
                runtime,
                "xxl-ai-session-" + sessionId,
                systemPrompt,
                history.messages(),
                currentPrompt.text(),
                currentPrompt.images(),
                tools,
                ragAdvisors.advisors());
        LlmChatTool.ChatCallbacks callbacks = new LlmChatTool.ChatCallbacks(
                onThinking, onContent, onToolCall, traceListener);
        try {
            return llmChatTool.chat(chatRequest, callbacks);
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

    // ==================== 执行过程片段（思考 / 工具 / 正文，按发生顺序） ====================

    /**
     * 节流快照：文本流式期间按最小间隔回写已生成内容与步骤，提升生成进程异常时的可恢复性
     */
    private void snapshotIfDue(long msgId, long[] lastSnapshotAt,
                               AtomicReference<StepBuffer> currentStep) {
        long now = System.currentTimeMillis();
        if (now - lastSnapshotAt[0] < SNAPSHOT_INTERVAL_MILLIS) {
            return;
        }
        lastSnapshotAt[0] = now;
        StepBuffer step = currentStep.get();
        if (step != null) {
            /* 快照只写当前步骤正文：中间步骤的过程正文不进入消息正文 */
            sessionTool.snapshotMessage(msgId, step.content.toString());
            sessionTool.snapshotModelEvent(step.eventId,
                    ChatEventCodec.modelLlmData(step.requestTrace,
                            step.thinking.toString(),
                            ChatEventCodec.modelResponse(step.thinking.toString(), step.content.toString(), null, null)
                    )
            );
        }
    }

    /**
     * 会话消息文本：历史消息 + 当前提问，用于上下文消息分项估算
     */
    private static String joinMessages(ContentTool.History history, String content) {
        StringBuilder text = new StringBuilder();
        if (history.messages() != null) {
            for (ContentTool.HistoryMessage item : history.messages()) {
                if (item != null && item.content() != null) {
                    text.append(item.content()).append('\n');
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
     * 单轮生成任务输入：助手消息、Agent、会话与用户原始输入
     */
    private record TurnInput(long msgId, long agentId, long sessionId, String content) {
    }

    /**
     * 生成运行上下文：生成线程（终止时中断）、后台进程跟踪器（装配后登记，终止/结束时回收）、终止标记
     */
    private record RunContext(long messageId,
                              Thread thread,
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
        /** 本步骤模型请求快照：开启步骤时固定，后续步骤新请求不覆盖 */
        private final String requestTrace;
        private final StringBuilder thinking = new StringBuilder();
        private final StringBuilder content = new StringBuilder();
        private long startedAt = System.currentTimeMillis();
        private Long endedAt;

        private StepBuffer(long eventId, String requestTrace) {
            this.eventId = eventId;
            this.requestTrace = requestTrace;
        }
    }

    /**
     * 工具调用引用：开始事件与事件 ID
     */
    private record ToolRef(long eventId, ToolCallEvent startEvent) {
    }

}
