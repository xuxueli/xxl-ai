package com.xxl.ai.api.business.schedule.scheduler;

import com.xxl.ai.api.business.schedule.constant.ScheduleLogStatusEnum;
import com.xxl.ai.api.business.schedule.mapper.ScheduledLogMapper;
import com.xxl.ai.api.business.schedule.mapper.ScheduledTaskMapper;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledLog;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.concurrent.CyclicThread;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.id.UUIDTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Collections;
import java.util.List;

/**
 * 定时任务日志巡检 Tool：循环线程，每 60s 检测一次，只负责把未结束日志回填终态
 *
 * <p>处理逻辑：
 * <pre>
 * 1. CyclicThread 启动时立即执行一次，之后每 60s 时钟边界对齐检测一次
 * 2. 抢占主节点锁 xxl:ai:schedule:lock:leader:log-watch，抢不到直接结束本轮
 * 3. 抢到锁后查询未结束日志 listRunning()，逐个处理：
 *    - 任务不存在：日志置失败
 *    - 会话不存在：日志置失败
 *    - 会话运行中：配置了超时且已到时则置失败，未配置超时则忽略
 *    - 会话已结束：按 completed 回填成功，否则失败
 * 4. finally 释放主节点锁
 * </pre>
 *
 * @author xxl-ai 2026-01-01
 */
@Component
public class ScheduleLogWatchTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ScheduleLogWatchTool.class);                     /* 日志打印 */

    private static final String LEADER_KEY = "xxl:ai:schedule:lock:leader:log-watch";                             /* 日志巡检主节点锁 */
    private static final long LEADER_TTL_MILLIS = 15_000;                                                         /* 主节点锁租期（毫秒） */

    @Value("${xxl-ai.schedule.log-watch-interval:60}")
    private int logWatchIntervalSeconds;                                                                          /* 日志巡检间隔（秒） */

    @Resource
    private ScheduledTaskMapper scheduledTaskMapper;                                                              /* 任务 Mapper */
    @Resource
    private ScheduledLogMapper scheduledLogMapper;                                                                /* 日志 Mapper */
    @Resource
    private SessionMapper sessionMapper;                                                                          /* 会话 Mapper，用于判断会话终态 */
    @Resource
    private SessionMessageMapper sessionMessageMapper;                                                            /* 会话消息 Mapper，用于解析失败原因 */
    @Resource
    private StringRedisTemplate stringRedisTemplate;                                                              /* Redis 字符串模板 */

    private final String instanceId = UUIDTool.getSimpleUUID();                                                  /* 当前实例标识，用作主节点锁持有者 */
    private CyclicThread cyclicThread;                                                                            /* 日志巡检循环线程 */

    /* 启动：拉起日志巡检循环线程 */
    @Override
    public void start() {
        // CyclicThread 启动时立即执行一次，之后按 interval 时钟边界对齐执行
        cyclicThread = new CyclicThread("xxl-ai-schedule-log-watch", true, this::watchRunningLogs,
                logWatchIntervalSeconds * 1000L, true);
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

    /* 日志巡检：抢占主节点锁，抢到后处理未结束日志，finally 释放锁 */
    private void watchRunningLogs() {
        // 抢占主节点锁，抢不到直接结束本轮
        Boolean locked = stringRedisTemplate.opsForValue().setIfAbsent(
                LEADER_KEY, instanceId, Duration.ofMillis(LEADER_TTL_MILLIS));
        if (!Boolean.TRUE.equals(locked)) {
            return;
        }

        long now = System.currentTimeMillis();
        try {
            List<ScheduledLog> runningLogs = scheduledLogMapper.listRunning();
            // 查询为空时按空列表处理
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
        } catch (Exception e) {
            logger.warn("定时任务日志巡检异常, err={}", e.getMessage());
        } finally {
            stringRedisTemplate.delete(LEADER_KEY);
        }
    }

    /* 会话结束即时回填：按会话ID处理关联的运行中日志（巡检仍保留作兜底） */
    public void watchBySession(long sessionId) {
        if (sessionId <= 0) {
            return;
        }
        long now = System.currentTimeMillis();
        try {
            List<ScheduledLog> runningLogs = scheduledLogMapper.listRunningBySessionId(sessionId);
            // 查询为空时按空列表处理
            if (runningLogs == null) {
                return;
            }
            for (ScheduledLog log : runningLogs) {
                try {
                    watchOne(log, now);
                } catch (Exception e) {
                    // 单条日志处理异常不影响其它日志，后续由巡检兜底
                    logger.warn("定时任务日志即时回填异常, logId={}, err={}", log.getId(), e.getMessage());
                }
            }
        } catch (Exception e) {
            logger.warn("定时任务日志即时回填异常, sessionId={}, err={}", sessionId, e.getMessage());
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

        Session session = log.getHandleSessionId() > 0 ? sessionMapper.load(log.getHandleSessionId()) : null;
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

    /* 截断日志错误文本到最大长度 */
    private static String truncate(String value) {
        if (value == null) {
            return "";
        }
        return value.length() > com.xxl.ai.api.business.schedule.constant.ScheduleConstant.LOG_ERROR_MAX_LENGTH
                ? value.substring(0, com.xxl.ai.api.business.schedule.constant.ScheduleConstant.LOG_ERROR_MAX_LENGTH) : value;
    }

}
