package com.xxl.ai.api.business.session.constant;

/**
 * 会话消息角色枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum SessionRoleEnum {

    /** 用户提问 */
    USER("user"),
    /** 助手回复 */
    ASSISTANT("assistant");

    private final String code;

    SessionRoleEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
