package com.xxl.ai.api.business.harness.model;

import java.util.List;

/**
 * 模型步骤监听器（harness 运行时观测）
 *
 * 一次步骤 = 一次真实模型响应；只做观测，不改变模型调用与流式输出。
 *
 * @author xxl-ai 2026-12-06
 */
public interface ModelStepListener {

    /**
     * 步骤开始：首个思考 / 正文增量到达前触发
     */
    void onStepStart();

    /**
     * 步骤结束：模型响应边界（finishReason）触发
     *
     * @param step 该步骤的思考、正文、用量与耗时
     */
    void onStepEnd(ModelStep step);

    /**
     * 步骤失败：流式响应异常中断时触发，携带中断前已收到的思考、正文、用量与耗时
     *
     * @param step 该步骤的思考、正文、用量与耗时
     */
    default void onStepError(ModelStep step) {
    }

    /**
     * 模型请求开始：每次真实模型请求前触发（含工具调用后的续跑请求）
     *
     * @param messages 本次实际发送给模型的消息快照（角色 / 文本）
     */
    default void onModelRequest(List<ModelRequestMessage> messages) {
    }

    /**
     * 模型步骤结果
     *
     * @param thinking   思考文本
     * @param content    正文文本
     * @param toolCalls  模型返回的工具调用（完整响应的一部分）
     * @param finishReason 结束原因
     * @param usage      Token 用量 JSON（可空）
     * @param durationMs 耗时（毫秒）
     */
    record ModelStep(String thinking, String content, List<ModelToolCall> toolCalls,
                     String finishReason, String usage, long durationMs) {
    }

    /**
     * 模型请求消息快照
     *
     * @param role    角色（system / user / assistant / tool）
     * @param content 文本内容
     */
    record ModelRequestMessage(String role, String content) {
    }

    /**
     * 模型返回的工具调用
     *
     * @param id        调用标识
     * @param name      工具名
     * @param arguments 调用入参（JSON 文本）
     */
    record ModelToolCall(String id, String name, String arguments) {
    }

}
