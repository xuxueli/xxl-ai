package com.xxl.ai.api.business.harness.rag;

import com.google.gson.Gson;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.harness.tool.ToolCallListener;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.id.UUIDTool;
import org.springframework.ai.chat.client.ChatClientRequest;
import org.springframework.ai.chat.client.ChatClientResponse;
import org.springframework.ai.chat.client.advisor.api.AdvisorChain;
import org.springframework.ai.chat.client.advisor.api.BaseAdvisor;
import org.springframework.ai.chat.client.advisor.vectorstore.QuestionAnswerAdvisor;
import org.springframework.ai.document.Document;
import reactor.core.scheduler.Scheduler;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 知识库检索追踪（harness，RAG Advisor 装饰器）
 * <p>
 * 包装 QuestionAnswerAdvisor：检索前下发 running 事件、检索后回填命中片段与耗时，
 * 让「知识库加载」在会话过程中作为独立工具事件展示；不改变检索与提示词注入行为。
 *
 * @author xxl-ai 2026-12-13
 */
public class RagTraceAdvisor implements BaseAdvisor {

    /** 展示文本上限：与工具轨迹保持一致，避免结果流与步骤落库膨胀 */
    private static final int MAX_TEXT_LENGTH = 4000;
    /** 结构化详情上限：超出后不再回填 JSON 详情 */
    private static final int MAX_DETAILS_LENGTH = 200_000;

    private static final Gson GSON = new Gson();

    private final BaseAdvisor delegate;          /* 真实检索 Advisor */
    private final String knowledgeBaseName;      /* 知识库名称（事件展示名） */
    private final ToolCallListener listener;     /* 执行轨迹监听器 */

    public RagTraceAdvisor(BaseAdvisor delegate, String knowledgeBaseName, ToolCallListener listener) {
        this.delegate = delegate;
        this.knowledgeBaseName = knowledgeBaseName;
        this.listener = listener;
    }

    @Override
    public ChatClientRequest before(ChatClientRequest request, AdvisorChain chain) {
        // 提取请求上下文信息
        String id = UUIDTool.getSimpleUUID();
        String query = request.prompt().getUserMessage() == null
                ? "" : request.prompt().getUserMessage().getText();
        long startedAt = System.currentTimeMillis();

        // 触发工具调用事件：RAG 检索开始
        listener.onToolCall(new ToolCallEvent(id,
                "KnowledgeRetrieval",
                ToolCallEvent.STATUS_RUNNING,
                ToolCallEvent.SOURCE_RAG, knowledgeBaseName,
                GSON.toJson(Map.of("query", query == null ? "" : query)),
                null,
                null,
                0));
        try {
            // 执行真实检索 Advisor
            ChatClientRequest next = delegate.before(request, chain);
            List<Document> documents = retrievedDocuments(next.context());

            // 触发工具调用事件：RAG 检索结束
            listener.onToolCall(new ToolCallEvent(id,
                    "KnowledgeRetrieval",
                    ToolCallEvent.STATUS_SUCCESS,
                    ToolCallEvent.SOURCE_RAG,
                    knowledgeBaseName,
                    null,
                    resultText(documents),
                    detailsText(documents),
                    System.currentTimeMillis() - startedAt)
            );
            return next;
        } catch (RuntimeException e) {
            // 触发工具调用事件：RAG 检索异常
            listener.onToolCall(new ToolCallEvent(id, "KnowledgeRetrieval", ToolCallEvent.STATUS_ERROR,
                    ToolCallEvent.SOURCE_RAG, knowledgeBaseName, null, clip(e.getMessage()),
                    null, System.currentTimeMillis() - startedAt));
            throw e;
        }
    }

    @Override
    public ChatClientResponse after(ChatClientResponse response, AdvisorChain chain) {
        // 直接委托给真实检索 Advisor
        return delegate.after(response, chain);
    }

    @Override
    public int getOrder() {
        return delegate.getOrder();
    }

    @Override
    public Scheduler getScheduler() {
        return delegate.getScheduler();
    }

    /**
     * 检索命中文档：QuestionAnswerAdvisor 在请求上下文中回填
     */
    @SuppressWarnings("unchecked")
    private static List<Document> retrievedDocuments(Map<String, Object> context) {
        Object value = context == null ? null : context.get(QuestionAnswerAdvisor.RETRIEVED_DOCUMENTS);
        return value instanceof List<?> list ? (List<Document>) list : List.of();
    }

    /**
     * 展示结果：命中段数与片段正文
     */
    private static String resultText(List<Document> documents) {
        if (documents == null || documents.isEmpty()) {
            return I18nUtil.getString("harness_rag_empty");
        }
        StringBuilder text = new StringBuilder(I18nUtil.getString("harness_rag_hit")
                .replace("{0}", String.valueOf(documents.size())));
        int index = 1;
        for (Document document : documents) {
            text.append('\n').append('[').append(index++).append("] ")
                    .append(document.getText() == null ? "" : document.getText());
        }
        return clip(text.toString());
    }

    /**
     * 结构化详情：片段标识、相似度与正文
     */
    private static String detailsText(List<Document> documents) {
        if (documents == null || documents.isEmpty()) {
            return null;
        }
        List<Map<String, Object>> list = new ArrayList<>(documents.size());
        for (Document document : documents) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", document.getId());
            item.put("score", document.getScore());
            item.put("text", document.getText());
            list.add(item);
        }
        String details = GSON.toJson(list);
        return details.length() > MAX_DETAILS_LENGTH ? null : details;
    }

    /**
     * 展示文本截断
     */
    private static String clip(String text) {
        if (text == null || text.length() <= MAX_TEXT_LENGTH) {
            return text;
        }
        return text.substring(0, MAX_TEXT_LENGTH) + "…";
    }

}
