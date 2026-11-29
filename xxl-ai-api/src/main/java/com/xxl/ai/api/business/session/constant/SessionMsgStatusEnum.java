package com.xxl.ai.api.business.session.constant;

/**
 * 消息状态枚举（一轮生成结果）
 *
 * 数值与 xxl_ai_session_msg.status 一致；实体仍以 int 存储，
 * 避免引入 MyBatis 枚举映射与前端协议变更。
 *
 * @author xxl-ai 2026-11-29
 */
public enum SessionMsgStatusEnum {

    /** 生成中（助手占位，可据消息ID续传） */
    GENERATING(0),
    /** 完成 */
    DONE(1),
    /** 失败（生成异常，保留已生成的部分内容） */
    FAILED(2),
    /** 中断（用户主动终止，保留已生成的部分内容） */
    ABORTED(3),
    /** 截断（达到模型输出长度上限，保留已生成的部分内容） */
    TRUNCATED(4);

    private final int code;

    SessionMsgStatusEnum(int code) {
        this.code = code;
    }

    public int getCode() {
        return code;
    }

}
