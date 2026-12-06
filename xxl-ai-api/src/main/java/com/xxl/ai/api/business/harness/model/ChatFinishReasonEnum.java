package com.xxl.ai.api.business.harness.model;

import org.springframework.ai.chat.metadata.FinishReasonCategory;

/**
 * 模型结束原因分类：Spring AI 标准分类 → 业务可识别的成功 / 失败
 *
 * 只有明确失败才判失败；其余分类一律放过，真正的异常由上层重试链路处理。
 *
 * @author xxl-ai 2026-12-06
 */
public enum ChatFinishReasonEnum {

    /** 模型正常结束 */
    COMPLETED(false, true),
    /** 输出达到长度上限被截断 */
    TRUNCATED(false, true),
    /** 模型发起工具调用，属于正常中间结束，后续仍会继续请求 */
    TOOL_CALL(false, false),
    /** 内容过滤 / 安全策略 / 拒答 */
    FILTERED(true, false),
    /** 无法识别的供应商结束原因 */
    OTHER(false, false),
    /** 未提供结束原因 */
    UNSPECIFIED(false, false);

    private final boolean failure;      /* 是否明确失败 */
    private final boolean terminal;     /* 是否已到本轮响应终止边界（流尾异常可忽略） */

    ChatFinishReasonEnum(boolean failure, boolean terminal) {
        this.failure = failure;
        this.terminal = terminal;
    }

    /* 是否明确失败 */
    public boolean isFailure() {
        return failure;
    }

    /* 是否已到响应终止边界 */
    public boolean isTerminal() {
        return terminal;
    }

    /* Spring AI 标准分类 → 业务结束原因 */
    public static ChatFinishReasonEnum of(FinishReasonCategory category) {
        if (category == null) {
            return UNSPECIFIED;
        }
        return switch (category) {
            case COMPLETED -> COMPLETED;
            case TRUNCATED -> TRUNCATED;
            case TOOL_CALL -> TOOL_CALL;
            case FILTERED -> FILTERED;
            case OTHER -> OTHER;
            case UNSPECIFIED -> UNSPECIFIED;
        };
    }

    /**
     * 是否明确失败：仅标准分类中的 FILTERED，以及供应商原始返回的 error / failed（Spring 归为 OTHER）
     */
    public static boolean isFailure(String finishReason, FinishReasonCategory category) {
        if (of(category).isFailure()) {
            return true;
        }
        return "error".equalsIgnoreCase(finishReason) || "failed".equalsIgnoreCase(finishReason);
    }

}
