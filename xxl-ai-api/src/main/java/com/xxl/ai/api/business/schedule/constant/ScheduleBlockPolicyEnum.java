package com.xxl.ai.api.business.schedule.constant;

/**
 * 定时任务会话阻塞策略枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum ScheduleBlockPolicyEnum {

    /** 本次忽略 */
    SKIP("skip"),
    /** 强制执行，停止旧会话后继续 */
    FORCE("force");

    private final String code;

    ScheduleBlockPolicyEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
