package com.xxl.ai.api.business.session.constant;

/**
 * 会话消息状态枚举
 *
 * 用户消息落库即 completed；助手消息从 running 收敛到终态。
 *
 * @author xxl-ai 2026-11-29
 */
public enum SessionMessageStatusEnum {

    /** 用户消息完成 */
    COMPLETED("completed"),
    /** 助手生成中（占位，可据消息ID续传） */
    RUNNING("running"),
    /** 助手生成成功 */
    SUCCESS("success"),
    /** 助手生成失败（保留已生成内容） */
    ERROR("error"),
    /** 助手生成被终止（保留已生成内容） */
    ABORTED("aborted"),
    /** 助手输出达到模型长度上限（保留已生成内容） */
    TRUNCATED("truncated");

    private final String code;

    SessionMessageStatusEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
