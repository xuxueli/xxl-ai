package com.xxl.ai.api.business.harness.model;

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
     * 模型步骤结果
     *
     * @param thinking   思考文本
     * @param content    正文文本
     * @param usage      Token 用量 JSON（可空）
     * @param durationMs 耗时（毫秒）
     */
    record ModelStep(String thinking, String content, String finishReason,
                     String usage, long durationMs) {
    }

}
