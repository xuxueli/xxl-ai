package com.xxl.ai.api.business.harness.model;

import org.springframework.ai.chat.client.ChatClientRequest;
import org.springframework.ai.chat.client.ChatClientResponse;
import org.springframework.ai.chat.client.advisor.api.StreamAdvisor;
import org.springframework.ai.chat.client.advisor.api.StreamAdvisorChain;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.chat.messages.ToolResponseMessage;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.core.Ordered;
import reactor.core.publisher.Flux;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/**
 * 模型请求快照 Advisor：在每次真实模型请求前抓取最终 messages（含 RAG 注入、历史、工具调用与工具结果），
 * 按步骤回调给调用方用于落库观测；仅观测，不改变请求内容。
 *
 * 顺序置于最内层（LOWEST_PRECEDENCE），确保在 ToolCallingAdvisor 的工具循环里每次模型请求都能命中。
 *
 * @author xxl-ai 2026-12-20
 */
public class ModelRequestAdvisor implements StreamAdvisor {

    private final Consumer<List<ModelStepListener.ModelRequestMessage>> listener;

    public ModelRequestAdvisor(Consumer<List<ModelStepListener.ModelRequestMessage>> listener) {
        this.listener = listener;
    }

    @Override
    public String getName() {
        return "Model Request Snapshot Advisor";
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE - 1;
    }

    @Override
    public Flux<ChatClientResponse> adviseStream(ChatClientRequest request, StreamAdvisorChain chain) {
        if (listener != null) {
            listener.accept(snapshot(request == null ? null : request.prompt()));
        }
        return chain.nextStream(request);
    }

    /**
     * 将本次模型请求的 Prompt 指令转换为轻量消息快照（只记录文本，不记录图片 Base64）
     */
    private static List<ModelStepListener.ModelRequestMessage> snapshot(Prompt prompt) {
        List<ModelStepListener.ModelRequestMessage> result = new ArrayList<>();
        if (prompt == null || prompt.getInstructions() == null) {
            return result;
        }
        for (Message message : prompt.getInstructions()) {
            if (message == null) {
                continue;
            }
            if (message instanceof ToolResponseMessage toolResponse) {
                for (ToolResponseMessage.ToolResponse response : toolResponse.getResponses()) {
                    result.add(new ModelStepListener.ModelRequestMessage("tool",
                            text(response.name()) + ": " + text(response.responseData())));
                }
                continue;
            }
            String content = text(message.getText());
            if (message instanceof AssistantMessage assistant && assistant.getToolCalls() != null) {
                for (AssistantMessage.ToolCall call : assistant.getToolCalls()) {
                    content = (content.isEmpty() ? "" : content + "\n")
                            + "[toolCall] " + text(call.name()) + "(" + text(call.arguments()) + ")";
                }
            }
            result.add(new ModelStepListener.ModelRequestMessage(roleOf(message), content));
        }
        return result;
    }

    /**
     * 消息角色：与 OpenAI 协议角色对齐（system / user / assistant / tool）
     */
    private static String roleOf(Message message) {
        MessageType type = message.getMessageType();
        if (type == null) {
            return "user";
        }
        return switch (type) {
            case SYSTEM -> "system";
            case ASSISTANT -> "assistant";
            case TOOL -> "tool";
            case USER -> "user";
        };
    }

    /**
     * 空安全文本
     */
    private static String text(String value) {
        return value == null ? "" : value;
    }
}
