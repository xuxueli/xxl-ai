package com.xxl.ai.api.business.session.constant;

/**
 * 会话状态枚举（最近一轮的运行结果，实时落库）
 *
 * 参考 Desk 的 Loop 状态，去掉云端不存在的人机协同状态（waiting-confirm）。
 *
 * @author xxl-ai 2026-11-29
 */
public enum SessionStatusEnum {

    /** 空闲（新建会话） */
    IDLE("idle"),
    /** 生成中 */
    RUNNING("running"),
    /** 最近一轮成功 */
    COMPLETED("completed"),
    /** 最近一轮失败 */
    FAILED("failed"),
    /** 最近一轮被终止 */
    ABORTED("aborted");

    private final String code;

    SessionStatusEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
