package com.xxl.ai.api.business.schedule.constant;

/**
 * 定时任务调度过期策略枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum ScheduleExpiredPolicyEnum {

    /** 忽略过期触发 */
    IGNORE("ignore"),
    /** 立即补跑一次 */
    RUN_ONCE("runOnce");

    private final String code;

    ScheduleExpiredPolicyEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
