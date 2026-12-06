package com.xxl.ai.api.business.session.constant;

/**
 * 会话事件类型枚举
 *
 * @author xxl-ai 2026-12-06
 */
public enum SessionEventTypeEnum {

    /** 一次真实模型响应 */
    MODEL("model"),
    /** 一次工具调用 */
    TOOL("tool"),
    /** 运行提示（RAG 降级、终止提示） */
    NOTICE("notice"),
    /** 失败重试提示 */
    RETRY("retry"),
    /** 失败提示 */
    ERROR("error");

    private final String code;

    SessionEventTypeEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
