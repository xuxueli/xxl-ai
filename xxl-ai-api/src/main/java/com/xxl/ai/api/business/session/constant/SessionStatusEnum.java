package com.xxl.ai.api.business.session.constant;

/**
 * 会话状态枚举（会话当前是否有在途生成）
 *
 * 列表接口按「是否存在 status=0 的消息」派生，不落库；
 * 与消息状态枚举是两个维度，禁止合并。
 *
 * @author xxl-ai 2026-11-29
 */
public enum SessionStatusEnum {

    /** 空闲 */
    IDLE("idle"),
    /** 生成中 */
    RUNNING("running");

    private final String code;

    SessionStatusEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
