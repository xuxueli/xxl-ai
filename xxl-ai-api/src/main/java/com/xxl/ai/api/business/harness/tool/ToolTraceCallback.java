package com.xxl.ai.api.business.harness.tool;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonParser;
import com.xxl.tool.id.UUIDTool;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.metadata.ToolMetadata;

/**
 * 工具调用追踪回调（harness 工具执行轨迹）
 *
 * 包装真实 ToolCallback：调用前下发 running 事件、调用后下发 done/error 事件与耗时，
 * 不改变工具定义、入参与返回值，仅旁路回传展示信息（MCP 展示名、JSON 结构化详情）。
 *
 * @author xxl-ai 2026-11-29
 */
public class ToolTraceCallback implements ToolCallback {

    /** 展示文本上限：入参与结果过长时截断，避免结果流与步骤落库膨胀 */
    private static final int MAX_TEXT_LENGTH = 4000;
    /** 结构化详情解析上限：超大文本不再尝试 JSON 解析，避免无意义的内存与 CPU 开销 */
    private static final int MAX_DETAILS_LENGTH = 200_000;

    private static final Gson GSON = new Gson();

    private final ToolCallback delegate;        /* 真实工具回调 */
    private final String source;                /* 工具来源：内置 / MCP */
    private final ToolCallListener listener;    /* 执行轨迹监听器 */

    public ToolTraceCallback(ToolCallback delegate, String source, ToolCallListener listener) {
        this.delegate = delegate;
        this.source = source;
        this.listener = listener;
    }

    @Override
    public ToolDefinition getToolDefinition() {
        return delegate.getToolDefinition();
    }

    @Override
    public ToolMetadata getToolMetadata() {
        return delegate.getToolMetadata();
    }

    @Override
    public String call(String toolInput) {
        return trace(toolInput, null);
    }

    @Override
    public String call(String toolInput, ToolContext toolContext) {
        return trace(toolInput, toolContext);
    }

    /**
     * 执行工具并回传开始/结束事件：工具抛错时先回传 error 事件再原样抛出，不影响模型侧错误处理
     */
    private String trace(String toolInput, ToolContext toolContext) {
        String id = UUIDTool.getSimpleUUID();
        String name = delegate.getToolDefinition().name();
        String label = toolLabel(name);
        long startedAt = System.currentTimeMillis();
        listener.onToolCall(new ToolCallEvent(id, name, ToolCallEvent.STATUS_RUNNING, source, label, clip(toolInput), null, null, 0));
        try {
            String result = toolContext == null ? delegate.call(toolInput) : delegate.call(toolInput, toolContext);
            listener.onToolCall(new ToolCallEvent(id, name, ToolCallEvent.STATUS_SUCCESS, source, label, null, clip(result),
                    clip(detailsOf(result)), System.currentTimeMillis() - startedAt));
            return result;
        } catch (RuntimeException | Error e) {
            listener.onToolCall(new ToolCallEvent(id, name, ToolCallEvent.STATUS_ERROR, source, label, null, clip(e.getMessage()),
                    null, System.currentTimeMillis() - startedAt));
            throw e;
        }
    }

    /**
     * 工具展示名：MCP 工具名形如「服务名__工具名」，还原为「服务 · 工具」；内置工具交给前端映射
     */
    private static String toolLabel(String name) {
        int index = name == null ? -1 : name.indexOf("__");
        if (index <= 0 || index >= name.length() - 2) {
            return null;
        }
        return name.substring(0, index) + " · " + name.substring(index + 2);
    }

    /**
     * 结构化详情：结果本身是 JSON 对象/数组时保留，供展开查看；普通文本返回 null
     */
    private static String detailsOf(String result) {
        if (result == null) {
            return null;
        }
        String trimmed = result.trim();
        if (trimmed.length() > MAX_DETAILS_LENGTH) {
            return null;
        }
        if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
            return null;
        }
        try {
            JsonElement element = JsonParser.parseString(trimmed);
            return element.isJsonObject() || element.isJsonArray() ? GSON.toJson(element) : null;
        } catch (Exception e) {
            return null;
        }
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
