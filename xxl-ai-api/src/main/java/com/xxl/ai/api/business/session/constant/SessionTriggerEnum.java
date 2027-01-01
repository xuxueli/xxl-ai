package com.xxl.ai.api.business.session.constant;

/**
 * 会话触发来源枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum SessionTriggerEnum {

    /** 普通对话 */
    MANUAL("manual"),
    /** 定时任务 */
    SCHEDULE("schedule");

    private final String code;

    SessionTriggerEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
