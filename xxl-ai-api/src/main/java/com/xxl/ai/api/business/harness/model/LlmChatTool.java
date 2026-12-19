package com.xxl.ai.api.business.harness.model;

import com.google.gson.Gson;
import com.xxl.ai.api.business.harness.content.ContentTool;
import com.xxl.ai.api.business.harness.tool.ToolBinding;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.business.harness.tool.ToolTraceCallback;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.api.Advisor;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.metadata.FinishReasonCategory;
import org.springframework.ai.chat.metadata.Usage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.content.Media;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * LLM 对话工具（harness，spring-ai）
 * <p>
 * 只负责「按给定模型与消息执行一次流式对话」：接收已装配好的系统指令、历史消息、工具与 Advisor，
 * 经 ChatClient 流式对话，增量通过回调输出（传输层由调用方决定：SSE / Redis Stream）。
 * 不含 Agent 装配、上下文构建、会话校验等业务编排（一律由上层业务 Service 负责）。
 *
 * @author xxl-ai 2026-09-12
 */
@Component
public class LlmChatTool {

    private static final Logger logger = LoggerFactory.getLogger(LlmChatTool.class);

    /**
     * 思考过程元数据键（spring-ai OpenAI 推理模型 reason_content）
     */
    private static final String KEY_REASONING = "reasoningContent";

    private static final Gson GSON = new Gson();

    @Resource
    private LlmModelFactory llmModelFactory;

    /**
     * 流式对话：装配消息 → 附加工具/Advisor → 增量输出
     *
     * @param request   对话请求（模型运行时、会话标识、系统指令 / 历史 / 当前输入、工具、RAG Advisor）
     * @param callbacks 流式增量与执行观测回调（可为空，空时按无回调处理）
     * @return 完整回复（内容 + 思考过程）
     */
    public ChatText chat(ChatRequest request, ChatCallbacks callbacks) {
        ChatCallbacks callback = callbacks == null ? ChatCallbacks.NONE : callbacks;

        // 1、创建 ChatClient（spring-ai）
        ChatClient chatClient = llmModelFactory.chatClient(request.runtime(), request.sessionId());

        // 2、消息装配：系统指令 + 历史（角色 / 文本 / 图片内容块）+ 当前用户消息
        ChatClient.ChatClientRequestSpec spec = chatClient.prompt()
                .messages(buildMessages(request));

        // 3、工具轮次分界：工具开始执行说明上一轮模型响应已结束，后续正文属于下一轮
        AtomicBoolean toolRoundBoundary = new AtomicBoolean(false);

        // 4、附加工具（ToolCallback / ToolCallbackProvider / @Tool 对象）：
        // 需要轨迹时逐个归一为 ToolCallback 并包装，旁路回传执行事件；否则沿用 ChatClient 原生装配
        if (request.tools() != null && !request.tools().isEmpty()) {
            ToolCallListener onToolCall = callback.onToolCall();
            if (onToolCall != null) {
                List<ToolCallback> traced = new ArrayList<>();
                ToolCallListener boundaryListener = event -> {
                    if (ToolCallEvent.STATUS_RUNNING.equals(event.status())) {
                        toolRoundBoundary.set(true);
                    }
                    onToolCall.onToolCall(event);
                };
                for (ToolBinding binding : request.tools()) {
                    addTracedCallbacks(traced, binding.tool(), binding.source(), boundaryListener);
                }
                if (!traced.isEmpty()) {
                    spec = spec.tools(traced.toArray());
                }
            } else {
                spec = spec.tools(request.tools().stream().map(ToolBinding::tool).toArray());
            }
        }

        // 5、附加 Advisor：业务 RAG Advisor + 模型请求快照 Advisor（置于最内层）
        List<Advisor> advisors = new ArrayList<>();

        // 5.1、知识库检索 Advisor：用于 RAG 检索，供模型请求时注入检索结果
        if (request.ragAdvisors() != null && !request.ragAdvisors().isEmpty()) {
            advisors.addAll(request.ragAdvisors());
        }

        // 5.2、请求快照 Advisor：每次真实模型请求前记录输入消息，供落库观测
        ModelStepListener onModelStep = callback.onModelStep();
        if (onModelStep != null) {
            advisors.add(new ModelRequestAdvisor(onModelStep::onModelRequest));
        }
        if (!advisors.isEmpty()) {
            spec = spec.advisors(advisors);
        }

        // 6、流式对话并经回调输出：思考过程增量 / 回复内容增量
        return stream(request.sessionId(), spec, callback, toolRoundBoundary);
    }

    /**
     * 工具归一化：ToolCallback 直接包装、ToolCallbackProvider 展开、@Tool 对象转为方法回调，统一加入追踪
     */
    private static void addTracedCallbacks(List<ToolCallback> traced, Object tool, String source,
                                           ToolCallListener listener) {
        if (tool instanceof ToolCallback callback) {
            traced.add(new ToolTraceCallback(callback, source, listener));
        } else if (tool instanceof ToolCallbackProvider provider) {
            for (ToolCallback callback : provider.getToolCallbacks()) {
                traced.add(new ToolTraceCallback(callback, source, listener));
            }
        } else {
            for (ToolCallback callback : ToolCallbacks.from(tool)) {
                traced.add(new ToolTraceCallback(callback, source, listener));
            }
        }
    }

    /**
     * 消息装配：系统指令 + 历史（角色 / 文本 / 图片内容块）+ 当前用户消息
     */
    private static List<Message> buildMessages(ChatRequest request) {
        List<Message> messages = new ArrayList<>();
        if (StringTool.isNotBlank(request.systemPrompt())) {
            messages.add(new SystemMessage(request.systemPrompt()));
        }
        List<ContentTool.HistoryMessage> history = request.history();
        if (history != null) {
            for (ContentTool.HistoryMessage message : history) {
                if (message == null || StringTool.isBlank(message.role())) {
                    continue;
                }
                String text = message.content() == null ? "" : message.content();
                if ("user".equals(message.role())) {
                    messages.add(userMessage(text, message.images()));
                } else if ("assistant".equals(message.role())) {
                    // 推理模型上下文仅注入回复内容，思考过程不进入上下文
                    messages.add(new AssistantMessage(text));
                }
            }
        }
        messages.add(userMessage(request.content(), request.images()));
        return messages;
    }

    /**
     * 构建用户消息：有图片内容块时使用多模态 UserMessage（图片直接传入模型），否则纯文本
     */
    private static UserMessage userMessage(String text, List<Media> media) {
        String safeText = text == null ? "" : text;
        if (media == null || media.isEmpty()) {
            return new UserMessage(safeText);
        }
        UserMessage.Builder builder = UserMessage.builder().media(media);
        if (StringTool.isNotBlank(safeText)) {
            builder.text(safeText);
        }
        return builder.build();
    }

    /**
     * 流式对话并经回调输出：思考过程增量 / 回复内容增量
     *
     * <p>
     * 同步消费流式响应：回调抛出（如会话终止）或线程中断时由循环直接中断。
     * 增量仅判空、不判空白——模型会单独下发换行（如 "\n"），用 isNotBlank 会吞掉换行。
     *
     * @param sessionId         会话标识（Header {session} 占位替换）
     * @param spec              流式对话请求规格
     * @param callbacks         流式增量与执行观测回调
     * @param toolRoundBoundary 工具调用轮次边界标识
     * @return 生成的完整聊天文本
     */
    private ChatText stream(String sessionId,
                            ChatClient.ChatClientRequestSpec spec,
                            ChatCallbacks callbacks,
                            AtomicBoolean toolRoundBoundary) {

        Consumer<String> onThinking = callbacks.onThinking();
        Consumer<String> onContent = callbacks.onContent();
        ModelStepListener onModelStep = callbacks.onModelStep();
        // 流式对话响应
        Flux<ChatResponse> chatResponses = spec.stream().chatResponse();
        StringBuilder fullText = new StringBuilder();
        StringBuilder thinkText = new StringBuilder();

        // 耗时与空闲观测：区分「整轮超时」与「长时间收不到数据」
        long startedAt = System.currentTimeMillis();
        long lastChunkAt = startedAt;

        // 思考过程增量计算：与上轮累积内容比较，取首现差异子串；无变化返回 null
        String prevReasoning = "";

        // 步骤结算：当前步骤、待归并用量与步数统一由 StepCycle 维护，避免各分支各自计数
        StepCycle cycle = new StepCycle();
        // 是否被截断：模型响应中明确标记截断或传输中断未收到结束原因
        boolean truncated = false;
        /* 是否已收到模型结束原因：用于忽略流尾连接异常，避免把完整响应误判为失败 */
        boolean completed = false;
        /* 是否命中明确失败结束原因：即使已有正文也必须重试，不能按截断放过 */
        boolean finishFailed = false;
        /* 是否已收到任意结束原因：收到后中断不再视为「半截正文」，交由结束原因分类处理 */
        boolean finishBoundary = false;

        // 逐条消费流式响应
        try {
            for (ChatResponse chatResponse : chatResponses.toIterable()) {
                lastChunkAt = System.currentTimeMillis();

                // 1、设置工具轮次边界标识，供后续步骤结束时判断
                if (toolRoundBoundary != null && toolRoundBoundary.getAndSet(false)) {
                    cycle.closeToolRound(onModelStep);
                    prevReasoning = "";
                }

                // 2、归并用量：当前步骤 + 整轮汇总，保证步骤事件与 ChatText 口径一致
                Usage usage = chatResponse.getMetadata() == null ? null : chatResponse.getMetadata().getUsage();
                cycle.pending(usage);

                // 3、获取生成结果（包含思考过程与回复内容）
                Generation generation = chatResponse.getResult();
                String finishReason = generation == null || generation.getMetadata() == null
                        ? null
                        : generation.getMetadata().getFinishReason();

                // 3.1、收到结束原因
                if (StringTool.isNotBlank(finishReason)) {
                    // 标记已收到结束原因，供后续步骤结束时判断
                    finishBoundary = true;
                    FinishReasonCategory category = generation.getMetadata().getFinishReasonCategory();
                    ChatFinishReasonEnum reason = ChatFinishReasonEnum.of(category);

                    // 明确失败结束原因：抛异常交上层重试
                    if (ChatFinishReasonEnum.isFailure(finishReason, category)) {
                        finishFailed = true;
                        throw new IllegalStateException(I18nUtil.getString("chat_finish_reason_failed").replace("{0}", finishReason));
                    }

                    // 明确终止边界：如模型发起工具调用属于正常中间结束，后续仍会继续请求
                    completed = reason.isTerminal();
                }

                // 3.2、生成结果为空或无输出：仅记录结束原因并继续循环，避免空输出导致步骤结束异常
                if (generation == null || generation.getOutput() == null) {
                    if (StringTool.isNotBlank(finishReason)) {
                        cycle.markFinished(finishReason);
                    }
                    continue;
                }

                // 3.3、当前步骤结束：若上一轮已结束则结束步骤并开启新步骤，保证每轮模型响应都对应一个步骤
                if (cycle.finished()) {
                    cycle.end(onModelStep);
                }

                // 4、增量输出：
                // 4.1、思考过程增量输出：
                Message output = generation.getOutput();
                Object reasoningObj = output.getMetadata().get(KEY_REASONING);
                String reasoning = reasoningObj instanceof String value ? value : null;

                // 计算与上轮累积内容的差异子串，若有则回调
                String delta = computeReasoningDelta(prevReasoning, reasoning);
                if (StringTool.isNotEmpty(delta)) {
                    cycle.step().start(onModelStep);
                    prevReasoning = reasoning;
                    thinkText.append(delta);
                    cycle.step().addThinking(delta);
                    if (onThinking != null) {
                        onThinking.accept(delta);
                    }
                }

                // 4.2、回复内容增量输出
                String chunk = output.getText();
                if (StringTool.isNotEmpty(chunk)) {
                    cycle.step().start(onModelStep);
                    fullText.append(chunk);
                    cycle.step().addContent(chunk);
                    if (onContent != null) {
                        onContent.accept(chunk);
                    }
                }

                // 4.3、工具调用增量输出：工具调用也是模型响应的一部分，随步骤落库，供会话轨迹查看完整返回
                List<AssistantMessage.ToolCall> toolCalls = output instanceof AssistantMessage assistant
                        ? assistant.getToolCalls() : List.of();
                if (!toolCalls.isEmpty()) {
                    cycle.step().addToolCalls(toolCalls);
                }

                // 5、响应结束边界：记录截断标记并结束用量与步数
                if (StringTool.isNotBlank(finishReason)) {
                    finishBoundary = true;
                    if (ChatFinishReasonEnum.of(generation.getMetadata().getFinishReasonCategory())
                            == ChatFinishReasonEnum.TRUNCATED) {
                        truncated = true;
                    }
                    cycle.markFinished(finishReason);
                }
            }
        } catch (RuntimeException e) {
            // 1、整轮耗时：从开始到异常抛出
            long now = System.currentTimeMillis();
            long elapsedMs = now - startedAt;   // 整轮耗时
            long idleMs = now - lastChunkAt;    // 最后一次增量输出到异常抛出的空闲耗时
            String rootCause = rootCauseMessage(e);

            // 2、异常处理：
            if (finishFailed) {
                // 2.1、明确失败结束原因：无论是否已有正文都收敛步骤并交由上层重试
                logger.error("Chat 流明确失败, sessionId={}, elapsedMs={}, idleMs={}, contentChars={}, err={}, rootCause={}",
                        sessionId, elapsedMs, idleMs, fullText.length(), e.getMessage(), rootCause, e);
                cycle.fail(onModelStep);
                throw e;
            } else if (completed) {
                // 2.2、已收到结束原因：忽略流尾异常，按完整响应处理
                logger.warn("Chat 流已结束，忽略尾部异常, sessionId={}, elapsedMs={}, idleMs={}, err={}, rootCause={}",
                        sessionId, elapsedMs, idleMs, e.getMessage(), rootCause);
                logger.debug("Chat 流尾部异常明细, sessionId={}", sessionId, e);
            } else if (!finishBoundary && fullText.length() > 0) {
                // 2.3、未收到任何结束原因的传输中断：保留已生成内容，按截断结束，不整轮重试
                truncated = true;
                cycle.absorb();
                logger.warn("Chat 流中断，按截断结束, sessionId={}, elapsedMs={}, idleMs={}, contentChars={}, err={}, rootCause={}",
                        sessionId, elapsedMs, idleMs, fullText.length(), e.getMessage(), rootCause);
                logger.debug("Chat 流中断明细, sessionId={}", sessionId, e);
            } else {
                // 2.4、整轮未完成：无正文或已过结束边界的中断，收尾步骤并交由上层重试
                logger.error("Chat 流在完成前异常, sessionId={}, elapsedMs={}, idleMs={}, contentChars={}, err={}, rootCause={}",
                        sessionId, elapsedMs, idleMs, fullText.length(), e.getMessage(), rootCause, e);
                cycle.fail(onModelStep);
                throw e;
            }
        }

        /*
         * usage处理：若有尾随 usage 则归并到当前步骤，保证步骤事件与 ChatText 口径一致
         *  - Spring AI 工具轮次会把上一轮累计用量补发在结束后的 usage-only 响应里，
         *  - 必须并入当前步骤后再结束，否则步骤用量会丢失（表现为 Token 全 0）。
         */
        cycle.settleTail(onModelStep);
        cycle.ensureStep(fullText.length() > 0 || thinkText.length() > 0);
        String usage = cycle.usageJson();

        // 返回完整聊天文本：正文 + 思考过程 + 截断标记 + 用量 + 步数
        return new ChatText(fullText.toString(), thinkText.toString(), truncated, usage, cycle.steps());
    }

    /**
     * 模型步骤累积器：把一次模型响应的思考、正文与用量归并后一次性回调
     */
    private static final class StepState {

        private boolean active;
        private long startedAt;
        private final StringBuilder thinking = new StringBuilder();
        private final StringBuilder content = new StringBuilder();
        /* 工具调用按 id 去重：流式响应可能分块到达 */
        private final Map<String, AssistantMessage.ToolCall> toolCalls = new LinkedHashMap<>();
        private String finishReason;
        private int promptTokens;
        private int completionTokens;
        private long cacheReadTokens;
        private long cacheWriteTokens;

        private boolean active() {
            return active;
        }

        private void start(ModelStepListener listener) {
            if (active) {
                return;
            }
            active = true;
            startedAt = System.currentTimeMillis();
            if (listener != null) {
                listener.onStepStart();
            }
        }

        private void addThinking(String delta) {
            thinking.append(delta);
        }

        private void addContent(String delta) {
            content.append(delta);
        }

        private void addToolCalls(List<AssistantMessage.ToolCall> calls) {
            for (AssistantMessage.ToolCall call : calls) {
                toolCalls.putIfAbsent(call.id(), call);
            }
        }

        private List<ModelStepListener.ModelToolCall> modelToolCalls() {
            List<ModelStepListener.ModelToolCall> list = new ArrayList<>(toolCalls.size());
            for (AssistantMessage.ToolCall call : toolCalls.values()) {
                list.add(new ModelStepListener.ModelToolCall(call.id(), call.name(), call.arguments()));
            }
            return list;
        }

        private void addUsage(Usage usage) {
            if (usage == null) {
                return;
            }
            promptTokens += nullSafe(usage.getPromptTokens());
            completionTokens += nullSafe(usage.getCompletionTokens());
            cacheReadTokens += nullSafe(usage.getCacheReadInputTokens());
            cacheWriteTokens += nullSafe(usage.getCacheWriteInputTokens());
        }

        private void end(ModelStepListener listener) {
            if (!active) {
                start(listener);
            }
            if (listener != null) {
                listener.onStepEnd(result());
            }
            reset();
        }

        private void fail(ModelStepListener listener) {
            if (!active) {
                return;
            }
            if (listener != null) {
                listener.onStepError(result());
            }
            reset();
        }

        private ModelStepListener.ModelStep result() {
            return new ModelStepListener.ModelStep(
                    thinking.toString(),
                    content.toString(),
                    modelToolCalls(),
                    finishReason,
                    buildUsage(promptTokens, completionTokens, cacheReadTokens, cacheWriteTokens),
                    Math.max(System.currentTimeMillis() - startedAt, 0));
        }

        private void reset() {
            active = false;
            startedAt = 0;
            thinking.setLength(0);
            content.setLength(0);
            toolCalls.clear();
            finishReason = null;
            promptTokens = 0;
            completionTokens = 0;
            cacheReadTokens = 0;
            cacheWriteTokens = 0;
        }

    }

    /**
     * 整轮用量合计：同时累加到当前步骤与整轮汇总，保证步骤事件与 ChatText 口径一致
     */
    private static final class UsageTotals {

        private int promptTokens;
        private int completionTokens;
        private long cacheReadTokens;
        private long cacheWriteTokens;

        private void absorb(StepState step, Usage usage) {
            if (usage == null) {
                return;
            }
            promptTokens += nullSafe(usage.getPromptTokens());
            completionTokens += nullSafe(usage.getCompletionTokens());
            cacheReadTokens += nullSafe(usage.getCacheReadInputTokens());
            cacheWriteTokens += nullSafe(usage.getCacheWriteInputTokens());
            step.addUsage(usage);
        }

        private String toJson() {
            return buildUsage(promptTokens, completionTokens, cacheReadTokens, cacheWriteTokens);
        }

    }

    /**
     * 步骤结算器：当前步骤、待归并用量与步数统一在此维护，避免流式分支各自计数
     */
    private static final class StepCycle {

        private final StepState step = new StepState();
        private final UsageTotals totals = new UsageTotals();
        private Usage pendingUsage;
        private boolean stepFinished;
        private int steps;

        private StepState step() {
            return step;
        }

        private int steps() {
            return steps;
        }

        private boolean finished() {
            return stepFinished;
        }

        /**
         * 记录一条有效用量：步骤结算时统一归并
         */
        private void pending(Usage usage) {
            if (hasUsage(usage)) {
                pendingUsage = usage;
            }
        }

        /**
         * 响应边界到达：计步 + 记录结束原因 + 归并用量（不关闭步骤，等待可能的尾随 usage）
         */
        private void markFinished(String finishReason) {
            steps++;
            step.finishReason = finishReason;
            absorb();
            stepFinished = true;
        }

        /**
         * 工具轮次分界：上一轮模型响应结束，计数后立即关闭步骤
         */
        private void closeToolRound(ModelStepListener listener) {
            if (!stepFinished) {
                steps++;
            }
            step.finishReason = "tool_calls";
            absorb();
            step.end(listener);
            stepFinished = false;
        }

        /**
         * 关闭已结算步骤：归并尾随用量后回调 onStepEnd
         */
        private void end(ModelStepListener listener) {
            absorb();
            step.end(listener);
            stepFinished = false;
        }

        /**
         * 流结束兜底：归并尾随用量并关闭未结算步骤
         */
        private void settleTail(ModelStepListener listener) {
            absorb();
            if (!step.active() && !stepFinished) {
                return;
            }
            if (!stepFinished) {
                steps++;
            }
            step.end(listener);
            stepFinished = false;
        }

        /**
         * 失败收尾：归并用量并回调 onStepError
         */
        private void fail(ModelStepListener listener) {
            absorb();
            step.fail(listener);
            stepFinished = false;
        }

        /**
         * 归并待处理用量：同时累加到步骤与整轮汇总
         */
        private void absorb() {
            totals.absorb(step, pendingUsage);
            pendingUsage = null;
        }

        /**
         * 无上报结束原因时的步数兜底
         */
        private void ensureStep(boolean hasContent) {
            if (steps == 0 && hasContent) {
                steps = 1;
            }
        }

        private String usageJson() {
            return totals.toJson();
        }

    }

    /**
     * 是否为有效用量：Spring AI 无用量时返回 EmptyUsage（非 null、各项为 0）
     */
    private static boolean hasUsage(Usage usage) {
        return usage != null
                && nullSafe(usage.getPromptTokens()) + nullSafe(usage.getCompletionTokens()) > 0;
    }

    /**
     * 用量整数读取：空值按 0
     */
    private static int nullSafe(Integer value) {
        return value == null ? 0 : value;
    }

    /**
     * 用量长整数读取：空值按 0
     */
    private static long nullSafe(Long value) {
        return value == null ? 0 : value;
    }

    /**
     * 本轮用量汇总为 JSON（无用量返回 null）
     * <p>
     * 供应商上报的 promptTokens 已包含缓存读写部分，「未缓存输入」需扣除缓存命中 / 写入。
     */
    private static String buildUsage(int promptTokens, int completionTokens, long cacheReadTokens, long cacheWriteTokens) {
        int totalTokens = promptTokens + completionTokens;
        if (totalTokens <= 0) {
            return null;
        }
        long cachedTokens = Math.min((long) promptTokens, cacheReadTokens + cacheWriteTokens);
        long inputTokens = Math.max((long) promptTokens - cachedTokens, 0);
        Map<String, Object> usage = new LinkedHashMap<>();
        usage.put("input", inputTokens);
        usage.put("output", completionTokens);
        usage.put("totalTokens", totalTokens);
        usage.put("cacheRead", cacheReadTokens);
        usage.put("cacheWrite", cacheWriteTokens);
        return GSON.toJson(usage);
    }

    /**
     * 异常链最深原因：SDK 常把真实网络错误包成 Stream failed，这里补出根因
     */
    private static String rootCauseMessage(Throwable failure) {
        Throwable current = failure;
        String message = null;
        while (current != null) {
            if (StringTool.isNotBlank(current.getMessage())) {
                message = current.getMessage();
            }
            current = current.getCause();
        }
        return message;
    }

    /**
     * 推理内容增量计算：与上轮累积内容比较，取首现差异子串；无变化返回 null
     */
    private static String computeReasoningDelta(String prevReasoning, String reasoning) {
        if (StringTool.isBlank(reasoning) || reasoning.equals(prevReasoning)) {
            return null;
        }
        if (reasoning.startsWith(prevReasoning)) {
            return reasoning.substring(prevReasoning.length());
        }
        return reasoning;
    }

    /**
     * 对话请求（模型运行时、会话标识、消息装配与工具 / RAG Advisor）
     *
     * @param runtime      模型运行时配置（需为对话模型）
     * @param sessionId    会话标识（Header {session} 占位替换）
     * @param systemPrompt 系统指令（已由调用方解析，可为空）
     * @param history      历史消息（角色 / 文本 / 图片内容块）
     * @param content      当前用户消息文本
     * @param images       当前用户消息图片内容块（非多模态或图片不可直传时为空）
     * @param tools        已装配的工具（ToolCallback / @Tool 对象，可为空）
     * @param ragAdvisors  已装配的知识库检索 Advisor（RAG，可为空）
     */
    public record ChatRequest(SupplierRuntime runtime,
                              String sessionId,
                              String systemPrompt,
                              List<ContentTool.HistoryMessage> history,
                              String content,
                              List<Media> images,
                              List<ToolBinding> tools,
                              List<Advisor> ragAdvisors) {

        /**
         * 纯文本单轮对话请求（无工具 / RAG / 图片），用于记忆生成等内部聚合场景
         */
        public static ChatRequest plain(SupplierRuntime runtime, String sessionId,
                                        String systemPrompt, String content) {
            return new ChatRequest(runtime, sessionId, systemPrompt, List.of(), content, null, null, null);
        }
    }

    /**
     * 流式对话回调（均可空；空时按无回调处理）
     *
     * @param onThinking  思考过程增量回调
     * @param onContent   回复内容增量回调
     * @param onToolCall  工具调用轨迹回调（空时不追踪）
     * @param onModelStep 模型步骤回调（仅用于执行过程观测）
     */
    public record ChatCallbacks(Consumer<String> onThinking,
                                Consumer<String> onContent,
                                ToolCallListener onToolCall,
                                ModelStepListener onModelStep) {

        /** 无回调：只聚合最终文本，不接收流式增量与观测事件 */
        public static final ChatCallbacks NONE = new ChatCallbacks(null, null, null, null);
    }

    /**
     * LLM 对话结果（内容 + 思考过程 + 用量/步数/截断标记）
     *
     * @param content   回复内容
     * @param thinking  思考过程（推理模型，可为空）
     * @param truncated 是否被截断：输出长度上限或连接关闭
     * @param usage     本轮 Token 用量（JSON，可空）
     * @param steps     本轮模型响应次数
     */
    public record ChatText(String content, String thinking, boolean truncated, String usage, int steps) {
    }
}
