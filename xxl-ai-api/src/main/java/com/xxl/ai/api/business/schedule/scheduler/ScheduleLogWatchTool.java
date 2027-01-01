package com.xxl.ai.api.business.schedule.scheduler;

import com.xxl.ai.api.business.schedule.constant.ScheduleLogStatusEnum;
import com.xxl.ai.api.business.schedule.mapper.ScheduledLogMapper;
import com.xxl.ai.api.business.schedule.mapper.ScheduledTaskMapper;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledLog;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.business.session.service.SessionService;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.concurrent.CyclicThread;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 定时任务日志巡检 Tool：循环线程，每 60s 检测一次，只负责把未结束日志回填终态
 *
 * <p>处理逻辑：
 * <pre>
 * 1. CyclicThread 每 60s 检测一次
 * 2. 读取上次巡检更新时间 xxl:ai:schedule:log-watch:update-time
 *    ├─ 60s 内已更新：随机 sleep 60~70s 后返回，避免多节点重复巡检
 *    └─ 未更新或已超过 60s：
 *         1) 查询未结束日志 listRunning()
 *         2) 逐个处理：
 *            - 任务不存在：日志置失败
 *            - 会话不存在：日志置失败
 *            - 会话运行中：配置了超时且已到时则置失败，未配置超时则忽略
 *            - 会话已结束：按 completed 回填成功，否则失败
 *         3) 更新上次巡检时间 xxl:ai:schedule:log-watch:update-time
 * </pre>
 *
 * @author xxl-ai 2026-01-01
 */
@Component
public class ScheduleLogWatchTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ScheduleLogWatchTool.class);                     /* 日志打印 */

    private static final String UPDATE_TIME_KEY = "xxl:ai:schedule:log-watch:update-time";                        /* 上次巡检更新时间（毫秒时间戳） */
    private static final long RANDOM_SLEEP_EXTRA_MILLIS = 10_000L;                                                /* 随机休眠上限增量（毫秒） */

    @Value("${xxl-ai.schedule.log-watch-interval:60}")
    private int logWatchIntervalSeconds;                                                                          /* 日志巡检间隔（秒） */

    @Resource
    private ScheduledTaskMapper scheduledTaskMapper;                                                              /* 任务 Mapper */
    @Resource
    private ScheduledLogMapper scheduledLogMapper;                                                                /* 日志 Mapper */
    @Resource
    private SessionMessageMapper sessionMessageMapper;                                                            /* 会话消息 Mapper，用于解析失败原因 */
    @Resource
    private StringRedisTemplate stringRedisTemplate;                                                              /* Redis 字符串模板 */
    @Resource
    private SessionService sessionService;                                                                        /* 会话 Service */

    private CyclicThread cyclicThread;                                                                            /* 日志巡检循环线程 */

    /* 启动：拉起日志巡检循环线程 */
    @Override
    public void start() {
        cyclicThread = new CyclicThread("xxl-ai-schedule-log-watch", true, this::watchRunningLogs, logWatchIntervalSeconds * 1000L);
        cyclicThread.start();
        logger.info("定时任务日志巡检 Tool 启动");
    }

    /* 停止：关闭日志巡检线程 */
    @Override
    public void stop() {
        if (cyclicThread != null) {
            cyclicThread.stop();
        }
        logger.info("定时任务日志巡检 Tool 已停止");
    }

    /* 返回运行状态（SmartLifecycle 约定） */
    @Override
    public boolean isRunning() {
        return cyclicThread != null && cyclicThread.isRunning();
    }

    /* 日志巡检检测：60s 内更新过则随机休眠，否则执行运行中日志巡检并刷新更新时间 */
    private void watchRunningLogs() {
        long now = System.currentTimeMillis();
        long intervalMillis = logWatchIntervalSeconds * 1000L;
        try {
            Long lastUpdateAt = parseUpdateTime(stringRedisTemplate.opsForValue().get(UPDATE_TIME_KEY));
            // 巡检间隔内已有节点处理过：随机退避，避免多节点重复巡检
            if (lastUpdateAt != null && now - lastUpdateAt < intervalMillis) {
                sleepRandom(intervalMillis, intervalMillis + RANDOM_SLEEP_EXTRA_MILLIS);
                return;
            }

            List<ScheduledLog> runningLogs = scheduledLogMapper.listRunning();
            // 查询为空时按空列表处理，保证本轮更新时间正常写入
            if (runningLogs == null) {
                runningLogs = Collections.emptyList();
            }
            for (ScheduledLog log : runningLogs) {
                try {
                    watchOne(log, now);
                } catch (Exception e) {
                    // 单条日志巡检异常不影响同批其它日志
                    logger.warn("定时任务日志巡检异常, logId={}, err={}", log.getId(), e.getMessage());
                }
            }

            stringRedisTemplate.opsForValue().set(UPDATE_TIME_KEY, String.valueOf(System.currentTimeMillis()));
        } catch (InterruptedException e) {
            // 线程停止或随机退避被中断：保留中断标记并结束本轮
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            logger.warn("定时任务日志巡检异常, err={}", e.getMessage());
        }
    }

    /* 巡检单条运行中日志：只回填日志终态 */
    private void watchOne(ScheduledLog log, long now) {
        ScheduledTask task = scheduledTaskMapper.load(log.getTaskId());

        // 任务已删除：日志置失败
        if (task == null) {
            finishLog(log.getId(), ScheduleLogStatusEnum.FAILED.getCode(),
                    truncate(I18nUtil.getString("schedule_log_task_deleted")));
            return;
        }

        Session session = log.getHandleSessionId() > 0 ? sessionService.load(log.getHandleSessionId()) : null;
        // 会话缺失：无法判断结果，日志置失败
        if (session == null) {
            finishLog(log.getId(), ScheduleLogStatusEnum.FAILED.getCode(),
                    truncate(I18nUtil.getString("schedule_log_session_missing")));
            return;
        }

        long elapsed = log.getAddTime() == null ? 0 : now - log.getAddTime().getTime();
        long timeoutMillis = task.getHandleTimeoutMinutes() > 0 ? task.getHandleTimeoutMinutes() * 60_000L : 0;

        // 会话仍在运行：配置了超时且已到时则置失败，未配置超时或未到时则忽略
        if (SessionStatusEnum.RUNNING.getCode().equals(session.getStatus())) {
            if (timeoutMillis > 0 && elapsed >= timeoutMillis) {
                finishLog(log.getId(), ScheduleLogStatusEnum.FAILED.getCode(),
                        truncate(I18nUtil.getString("schedule_error_run_timeout")));
            }
            return;
        }

        // 会话已结束：按终态回填日志结果
        boolean success = SessionStatusEnum.COMPLETED.getCode().equals(session.getStatus());
        String status = success ? ScheduleLogStatusEnum.SUCCESS.getCode() : ScheduleLogStatusEnum.FAILED.getCode();
        String error = success ? "" : resolveSessionError(log.getHandleSessionId(), session.getStatus());
        finishLog(log.getId(), status, truncate(error));
    }

    /* 更新日志最终状态与错误信息 */
    private void finishLog(long logId, String status, String error) {
        scheduledLogMapper.finish(logId, status, error == null ? "" : error);
    }

    /* 解析失败状态下的错误信息：优先取最新消息错误，其次会话状态 */
    private String resolveSessionError(long sessionId, String sessionStatus) {
        try {
            SessionMessage latest = sessionMessageMapper.loadLatestBySessionId(sessionId);
            // 优先取最新消息的具体错误
            if (latest != null && StringTool.isNotBlank(latest.getError())) {
                return latest.getError();
            }
        } catch (Exception ignored) {
        }
        // 无具体错误时按会话状态给出兜底原因
        if (SessionStatusEnum.ABORTED.getCode().equals(sessionStatus)) {
            return I18nUtil.getString("schedule_log_session_aborted");
        }
        return I18nUtil.getString("schedule_error_run_failed");
    }

    /* 解析上次巡检更新时间，缺失或非法返回 null */
    private static Long parseUpdateTime(String value) {
        // 缺失值视为未更新
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Long.parseLong(value.trim());
        } catch (Exception e) {
            // 非法时间戳按未更新处理，触发一次巡检
            return null;
        }
    }

    /* 在 [minMillis, maxMillis] 区间内随机休眠 */
    private static void sleepRandom(long minMillis, long maxMillis) throws InterruptedException {
        long millis = ThreadLocalRandom.current().nextLong(minMillis, maxMillis + 1);
        Thread.sleep(millis);
    }

    /* 截断日志错误文本到最大长度 */
    private static String truncate(String value) {
        if (value == null) {
            return "";
        }
        return value.length() > com.xxl.ai.api.business.schedule.constant.ScheduleConstant.LOG_ERROR_MAX_LENGTH
                ? value.substring(0, com.xxl.ai.api.business.schedule.constant.ScheduleConstant.LOG_ERROR_MAX_LENGTH) : value;
    }

}
