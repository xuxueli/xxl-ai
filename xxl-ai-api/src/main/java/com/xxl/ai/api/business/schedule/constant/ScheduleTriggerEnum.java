package com.xxl.ai.api.business.schedule.constant;

/**
 * 定时任务触发方式枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum ScheduleTriggerEnum {

    /** 定时触发 */
    SCHEDULE("schedule"),
    /** 手动立即运行 */
    MANUAL("manual"),
    /** 过期补偿触发 */
    EXPIRED("expired");

    private final String code;

    ScheduleTriggerEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
