package com.xxl.ai.api.business.schedule.constant;

/**
 * 定时任务日志状态枚举
 *
 * @author xxl-ai 2026-01-01
 */
public enum ScheduleLogStatusEnum {

    /** 运行中 */
    RUNNING("running"),
    /** 执行成功 */
    SUCCESS("success"),
    /** 已跳过 */
    SKIPPED("skipped"),
    /** 执行失败 */
    FAILED("failed");

    private final String code;

    ScheduleLogStatusEnum(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

}
