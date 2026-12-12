package com.xxl.ai.api.business.harness.loop;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.xxl.ai.api.business.harness.content.ContentTool;
import com.xxl.ai.api.business.harness.model.ModelStepListener;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.supplier.model.SupplierRuntime;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 对话流事件编解码（harness 运行时）：模型事件 llm_data、思考 / 提示增量、模型请求快照的 JSON 组装
 *
 * @author xxl-ai 2026-12-12
 */
final class ChatEventCodec {

    private static final Gson GSON = new Gson();

    private ChatEventCodec() {
    }

    /**
     * 模型请求快照：系统指令 + 历史消息 + 当前提问，随模型事件落库
     */
    static String buildRequestTrace(SupplierRuntime runtime, String systemPrompt,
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
    static String modelLlmData(String requestTrace, String reasoning, String response) {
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
     * 完整响应快照：正文 + 思考 + 工具调用 + 结束原因（业务层可得的最高保真结构）
     *
     * @param thinking 思考内容
     * @param content 正文内容
     * @param toolCalls 工具调用列表
     * @param finishReason 结束原因
     * @return 完整响应快照 JSON 字符串
     */
    static String modelResponse(String thinking,
                                String content,
                                List<ModelStepListener.ModelToolCall> toolCalls,
                                String finishReason) {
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
        if (toolCalls != null) {
            for (ModelStepListener.ModelToolCall call : toolCalls) {
                JsonObject block = new JsonObject();
                block.addProperty("type", "toolCall");
                block.addProperty("id", call.id() == null ? "" : call.id());
                block.addProperty("name", call.name() == null ? "" : call.name());
                block.addProperty("arguments", call.arguments() == null ? "" : call.arguments());
                blocks.add(block);
            }
        }
        data.add("content", blocks);
        if (finishReason != null && !finishReason.isBlank()) {
            data.addProperty("finishReason", finishReason);
        }
        return GSON.toJson(data);
    }

    /**
     * 工具调用负载：携带步骤号，前端按步骤归属事件（知识库检索等模型请求前事件同样适用）
     */
    static String toolEventData(int stepNo, ToolCallEvent event) {
        JsonObject data = GSON.toJsonTree(event).getAsJsonObject();
        data.addProperty("stepNo", stepNo);
        return GSON.toJson(data);
    }

    /**
     * 思考增量负载：携带模型事件标识，前端按事件渲染（与落库 model 事件 1:1）
     */
    static String thinkingData(long eventId, int stepNo, String delta) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("eventId", eventId);
        data.put("stepNo", stepNo);
        data.put("delta", delta == null ? "" : delta);
        return GSON.toJson(data);
    }

    /**
     * 提示类事件负载：携带事件标识，前端按事件渲染（与落库 notice/retry 事件 1:1）
     */
    static String noticeData(long eventId, int stepNo, String text) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("eventId", eventId);
        data.put("stepNo", stepNo);
        data.put("text", text == null ? "" : text);
        return GSON.toJson(data);
    }

}
