package com.xxl.ai.api.business.schedule.constant;

/**
 * 定时任务常量
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduleConstant {

    private ScheduleConstant() {
    }

    /** 最小触发间隔（秒） */
    public static final int MIN_GAP_SECONDS = 60;

    /** 单个访客 × Agent 下最多任务数 */
    public static final int MAX_TASKS_PER_SCOPE = 100;

    /** 日志错误文本最大长度 */
    public static final int LOG_ERROR_MAX_LENGTH = 500;

    /** 运行中日志强制巡检兜底（毫秒） */
    public static final long RUN_STALE_MILLIS = 35 * 60 * 1000L;

    /** 超时后未收尾的强制处理宽限（毫秒） */
    public static final long RUN_TIMEOUT_GRACE_MILLIS = 5 * 60 * 1000L;

}
