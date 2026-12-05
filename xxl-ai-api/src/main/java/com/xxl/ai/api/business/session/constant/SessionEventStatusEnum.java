package com.xxl.ai.api.business.session.constant;

/**
 * 会话事件状态枚举
 *
 * @author xxl-ai 2026-12-06
 */
public enum SessionEventStatusEnum {

    /** 执行中 */
    RUNNING("running"),
    /** 正常完成 */
    SUCCESS("success"),
    /** 执行失败 */
    ERROR("error"),
    /** 终止 / 启动结算导致的未完成 */
    ABORTED("aborted");

    private final String code;

    SessionEventStatusEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
