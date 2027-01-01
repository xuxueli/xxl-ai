package com.xxl.ai.api.business.schedule.constant;

/**
 * 定时任务会话设置方式枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum ScheduleSessionModeEnum {

    /** 每次新建会话 */
    NEW("new"),
    /** 复用上次会话 */
    REUSE("reuse");

    private final String code;

    ScheduleSessionModeEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
