package com.xxl.ai.api.business.schedule.scheduler;

import com.xxl.ai.api.business.agent.mapper.AgentMapper;
import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.harness.loop.ChatTool;
import com.xxl.ai.api.business.schedule.constant.ScheduleBlockPolicyEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleConstant;
import com.xxl.ai.api.business.schedule.constant.ScheduleExpiredPolicyEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleLogStatusEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleSessionModeEnum;
import com.xxl.ai.api.business.schedule.constant.ScheduleTriggerEnum;
import com.xxl.ai.api.business.schedule.mapper.ScheduledLogMapper;
import com.xxl.ai.api.business.schedule.mapper.ScheduledTaskMapper;
import com.xxl.ai.api.business.schedule.scheduler.cron.CronTool;
import com.xxl.ai.api.business.schedule.model.adaptor.ScheduleAdaptor;
import com.xxl.ai.api.business.schedule.model.dto.ScheduleRedisTask;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledLog;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionTriggerEnum;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.service.SessionService;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.concurrent.CyclicThread;
import com.xxl.tool.concurrent.TimeWheel;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.id.UUIDTool;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 定时任务调度 Tool
 *
 * <p>调度主循环（CyclicThread 启动立即执行，之后每 1s 时钟边界对齐）：
 * <pre>
 * 1. 抢主节点锁，没抢到直接结束本轮；finally 释放锁
 * 2. 从本地任务快照读取全部任务
 * 3. 遍历启用任务：
 *    - Cron 非法跳过
 *    - 取任务“下次执行时间 trigger_last_at”：
 *        已过期超过阈值 → 按过期策略处理
 *        到点或 5s 内 → 推入时间轮
 *        5s 之外 → 本轮不处理
 *    - 计算新的下次执行时间；计算不出则停用任务并终止后续调度
 * 4. 清理已删除/停用任务的本地装载记录
 * 5. 批量更新任务的下次执行时间与启停状态到 DB
 * </pre>
 *
 * <p>时间轮 + 线程池（xxl-ai.schedule.executor-threads）：
 * <pre>
 * 到点触发任务执行：校验 Agent、计划时刻幂等、关联会话状态互斥、
 * 复用/新建会话、skip/force 阻塞策略、写日志、提交对话生成
 * </pre>
 *
 * @author xxl-ai 2026-01-01
 */
@Component
public class ScheduleDispatchTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ScheduleDispatchTool.class);                     /* 日志打印 */
    private static final long DISPATCH_LOOKAHEAD_MILLIS = 5000L;                                                  /* 提前装入时间轮的触发窗口（毫秒） */
    private static final int TASK_QUEUE_CAPACITY = 2000;                                                          /* 执行线程池任务队列容量 */

    private static final String LEADER_KEY = "xxl:ai:schedule:lock:leader:dispatch";                               /* 调度主节点锁 */
    private static final long LEADER_TTL_MILLIS = 15_000;                                                         /* 主节点锁租期（毫秒） */

    @Value("${xxl-ai.schedule.tick-interval:1000}")
    private long tickIntervalMillis;                                                                              /* 调度循环间隔（毫秒） */
    @Value("${xxl-ai.schedule.executor-threads:10}")
    private int executorThreads;                                                                                  /* 调度执行线程池大小 */
    @Value("${xxl-ai.schedule.missed-threshold:60}")
    private long missedThresholdSeconds;                                                                          /* 错过判定阈值（秒）：计划时间过去超过该值即判定为错过触发 */

    @Resource
    private ScheduleDataSyncTool scheduleDataSyncTool;                                                           /* 任务数据同步 Tool，负责 Redis 任务快照读写 */
    @Resource
    private ScheduledTaskMapper scheduledTaskMapper;                                                              /* 任务 Mapper */
    @Resource
    private ScheduledLogMapper scheduledLogMapper;                                                                /* 运行日志 Mapper */
    @Resource
    private AgentMapper agentMapper;                                                                              /* Agent Mapper */
    @Resource
    private StringRedisTemplate stringRedisTemplate;                                                              /* Redis 字符串模板 */
    @Resource
    private SessionService sessionService;                                                                        /* 会话 Service */
    @Resource
    private ChatTool chatTool;                                                                                    /* 对话生成投递工具 */
    @Resource
    private ChatService chatService;                                                                              /* 对话 Service，用于停止运行中会话 */

    private final String instanceId = UUIDTool.getSimpleUUID();                                                  /* 当前实例标识，用作主节点锁持有者 */
    private TimeWheel timeWheel;                                                                                  /* 触发时间轮：60 槽位，每槽 1 秒 */
    private ExecutorService taskExecutor;                                                                         /* 任务执行线程池 */
    private final AtomicInteger workerIndex = new AtomicInteger(1);                                               /* 执行线程编号 */
    private final Map<Long, String> armedSignatures = new ConcurrentHashMap<>();                                /* 已装入时间轮的任务签名：taskId → 签名 */
    private final Map<Long, Long> armedRunAt = new ConcurrentHashMap<>();                                       /* 已装入时间轮的触发时刻：taskId → runAt */
    private CyclicThread cyclicThread;                                                                          /* 调度循环线程 */

    /* 启动：拉起调度循环线程 */
    @Override
    public void start() {
        // 线程池大小可配置，默认 10 个线程；队列容量 1000，超过则拒绝提交
        taskExecutor = new ThreadPoolExecutor(
                executorThreads,
                executorThreads,
                0L,
                TimeUnit.MILLISECONDS,
                new LinkedBlockingQueue<>(TASK_QUEUE_CAPACITY), r -> {
                    Thread thread = new Thread(r, "xxl-ai-schedule-worker-" + workerIndex.getAndIncrement());
                    thread.setDaemon(true);
                    return thread;
                });

        // 时间轮：60 槽位，每槽 1 秒，提交到上面线程池执行
        timeWheel = new TimeWheel(60, 1000L, taskExecutor);
        timeWheel.start();

        // 调度循环线程：每 tickIntervalMillis 扫描一次 Redis 任务快照，装入时间轮并处理错过触发
        cyclicThread = new CyclicThread("xxl-ai-schedule-dispatch", true, this::dispatch, tickIntervalMillis, true);
        cyclicThread.start();
        logger.info("定时任务调度 Tool 启动, instanceId={}, executorThreads={}", instanceId, executorThreads);
    }

    /* 停止：关闭调度线程并释放主节点锁 */
    @Override
    public void stop() {
        if (cyclicThread != null) {
            cyclicThread.stop();
        }
        timeWheel.stop();
        logger.info("定时任务调度 Tool 已停止, instanceId={}", instanceId);
    }

    /* 返回运行状态（SmartLifecycle 约定） */
    @Override
    public boolean isRunning() {
        return cyclicThread != null && cyclicThread.isRunning();
    }

    /* 调度心跳：读取本地任务快照 → 找出待执行任务推时间轮 → 批量更新下次执行时间 */
    private void dispatch() {
        Boolean locked = stringRedisTemplate.opsForValue().setIfAbsent(
                LEADER_KEY, instanceId, Duration.ofMillis(LEADER_TTL_MILLIS));
        // 抢不到锁直接结束本轮；抢到后只在本轮调度期间持有，finally 中释放
        if (!Boolean.TRUE.equals(locked)) {
            return;
        }
        long now = System.currentTimeMillis();
        try {
            // 读取本地任务快照
            List<ScheduleRedisTask> cachedTasks = scheduleDataSyncTool.getAllTasks();
            // 存放本轮调度中计算出的任务下次执行时间更新：taskId → nextRunAt
            Map<Long, Long> nextRunUpdates = new HashMap<>();
            // 本轮仍启用的任务 ID；后面遍历已装载记录时，不在这个集合里的就是已删除或停用任务，需要清掉
            Set<Long> aliveTaskIds = new HashSet<>();

            // 1. 找出待调度任务，推送时间轮，并计算新的下次执行时间
            for (ScheduleRedisTask task : cachedTasks) {

                // 缓存包含全部任务，调度时只处理启用任务
                if (task.getTriggerEnabled() != 1) {
                    continue;
                }

                aliveTaskIds.add(task.getId());
                String normalized = CronTool.normalize(task.getTriggerExpression());
                // Cron 非法：当前任务无法调度，跳过
                if (normalized.isEmpty()) {
                    continue;
                }
                long nextAt = task.getTriggerLastAt();

                // 下次执行时间为空：按表达式重新计算
                if (nextAt <= 0) {
                    Date next = CronTool.nextRun(normalized, now);
                    if (next == null) {
                        // 计算不出下次执行时间：终止该任务调度
                        continue;
                    }
                    nextAt = next.getTime();
                }

                // 下次执行时间在 5s 窗口外：本轮不处理
                if (nextAt > now + DISPATCH_LOOKAHEAD_MILLIS) {
                    continue;
                }
                Date slotAt = new Date(nextAt);
                if (nextAt < now && now - nextAt > missedThresholdMillis()) {
                    // 计划执行时间已过去超过阈值：按过期策略处理
                    handleMissed(task, slotAt);
                } else {
                    // 到点或 5s 内即将到点：装入时间轮
                    armTask(task, nextAt, now);
                }
                // 计算下一次执行时间；计算不出则后续不再调度该任务
                Date following = CronTool.nextRun(normalized, Math.max(now, nextAt));
                if (following == null) {
                    // 计算不出下次执行时间：停用任务
                    task.setTriggerEnabled(0);
                    nextRunUpdates.put(task.getId(), 0L);
                    continue;
                }
                task.setTriggerLastAt(following.getTime());
                nextRunUpdates.put(task.getId(), following.getTime());
            }

            // 2. 清理已删除或停用任务的时间轮装载记录（时间轮旧回调会因 runAt 不匹配被忽略）
            for (Long taskId : new HashSet<>(armedSignatures.keySet())) {
                if (!aliveTaskIds.contains(taskId)) {
                    armedSignatures.remove(taskId);
                    armedRunAt.remove(taskId);
                }
            }

            // 3. 批量更新任务下次执行时间与启停状态到 DB（本地 Map 对象已同步修改）
            batchUpdateNextRun(nextRunUpdates);
        } catch (Throwable e) {
            logger.warn("定时任务调度异常, err={}", e.getMessage());
        } finally {
            stringRedisTemplate.delete(LEADER_KEY);
        }
    }

    /* 装载任务到时间轮；同一任务签名未变且已装载时跳过 */
    private void armTask(ScheduleRedisTask task, long runAt, long now) {
        String signature = signatureOf(task) + "|" + runAt;
        if (signature.equals(armedSignatures.get(task.getId()))
                && Long.valueOf(runAt).equals(armedRunAt.get(task.getId()))) {
            return;
        }
        long executeTime = Math.max(runAt, now + 1);
        boolean submitted = timeWheel.submitTask(executeTime, () -> handleDueTask(task.getId(), runAt));
        // 提交成功记录签名与触发时刻；提交失败（超出窗口或已过期）等待下轮重新计算
        if (submitted) {
            armedSignatures.put(task.getId(), signature);
            armedRunAt.put(task.getId(), runAt);
        } else {
            logger.warn("定时任务装入时间轮失败, taskId={}, executeTime={}", task.getId(), executeTime);
        }
    }

    /* 时间轮到期回调：校验任务有效性并执行（下次执行时间由调度主循环提前更新） */
    private void handleDueTask(long taskId, long runAt) {
        // 任务已重装或已停用：旧的时间轮回调放弃执行
        Long currentRunAt = armedRunAt.get(taskId);
        if (currentRunAt == null || currentRunAt != runAt) {
            return;
        }
        armedRunAt.remove(taskId);
        armedSignatures.remove(taskId);
        try {
            ScheduleRedisTask cacheTask = scheduleDataSyncTool.getTask(taskId);
            // 任务已删除或停用：直接忽略本次到期
            if (cacheTask == null || cacheTask.getTriggerEnabled() != 1) {
                return;
            }
            ScheduledTask task = ScheduleAdaptor.toTask(cacheTask);
            long now = System.currentTimeMillis();
            String normalized = CronTool.normalize(task.getTriggerExpression());
            // 表达式非法时不触发
            if (normalized.isEmpty()) {
                return;
            }
            // 回调执行时距离计划时间超过阈值：判定为错过触发，否则正常触发
            if (now - runAt > missedThresholdMillis()) {
                handleMissed(task, new Date(runAt));
            } else {
                executeTask(task, ScheduleTriggerEnum.SCHEDULE.getCode(), new Date(runAt), false);
            }
        } catch (Exception e) {
            logger.warn("时间轮任务触发异常, taskId={}, err={}", taskId, e.getMessage());
        }
    }

    /* 处理错过触发（缓存快照入口）：按过期策略忽略并记录日志，或立即补跑一次 */
    private void handleMissed(ScheduleRedisTask cacheTask, Date slotAt) {
        handleMissed(ScheduleAdaptor.toTask(cacheTask), slotAt);
    }

    /* 处理错过触发：按过期策略忽略并记录日志，或立即补跑一次 */
    private void handleMissed(ScheduledTask task, Date slotAt) {
        // 任务已删除或停用时不处理错过触发
        if (task == null || task.getTriggerEnabled() != 1) {
            return;
        }
        // 补跑策略：按原计划时刻异步触发一次（提交到时间轮线程池执行）
        if (ScheduleExpiredPolicyEnum.RUN_ONCE.getCode().equals(task.getTriggerExpiredPolicy())) {
            long executeTime = System.currentTimeMillis() + 1000L;
            if (!timeWheel.submitTask(executeTime, () ->
                    executeTask(task, ScheduleTriggerEnum.EXPIRED.getCode(), slotAt, false))) {
                logger.warn("定时任务过期补跑提交时间轮失败, taskId={}", task.getId());
            }
            return;
        }
        String invalidReason = invalidReasonOf(task, resolveAgent(task));
        boolean invalid = StringTool.isNotBlank(invalidReason);
        String reason = invalid ? invalidReason : I18nUtil.getString("schedule_log_expired_ignored");
        String status = invalid ? ScheduleLogStatusEnum.FAILED.getCode() : ScheduleLogStatusEnum.SKIPPED.getCode();
        insertSkipLog(task, ScheduleTriggerEnum.EXPIRED.getCode(), slotAt, status, reason);
    }

    /* 批量更新任务的下次执行时间与启停状态到 DB */
    private void batchUpdateNextRun(Map<Long, Long> nextRunUpdates) {
        if (nextRunUpdates.isEmpty()) {
            return;
        }
        List<ScheduledTask> updateItems = new ArrayList<>();
        for (Map.Entry<Long, Long> entry : nextRunUpdates.entrySet()) {
            ScheduleRedisTask cached = scheduleDataSyncTool.getTask(entry.getKey());
            ScheduledTask item = new ScheduledTask();
            item.setId(entry.getKey());
            item.setTriggerLastAt(entry.getValue() > 0 ? new Date(entry.getValue()) : null);
            item.setTriggerEnabled(cached == null ? 0 : cached.getTriggerEnabled());
            updateItems.add(item);
        }
        try {
            scheduledTaskMapper.batchUpdateNextRun(updateItems);
        } catch (Exception e) {
            logger.warn("定时任务下次执行时间批量更新失败, size={}, err={}", updateItems.size(), e.getMessage());
        }
    }

    /* 任务签名：由触发表达式、启用状态与下次执行时间组成 */
    private String signatureOf(ScheduleRedisTask task) {
        return task.getTriggerExpression() + "|" + task.getTriggerEnabled() + "|" + task.getTriggerLastAt();
    }

    // ==================== Redis 主节点锁与任务运行状态判断 ====================

    /* 判断任务关联会话是否仍在运行 */
    public boolean isSessionRunning(ScheduledTask task) {
        if (task == null || task.getHandleLastSessionId() <= 0) {
            return false;
        }
        Session session = sessionService.load(task.getHandleLastSessionId());
        return session != null && SessionStatusEnum.RUNNING.getCode().equals(session.getStatus());
    }

    // ==================== 任务执行（管理端/用户端立即运行、定时/过期/补触发共用） ====================

    /* 管理端/用户端立即运行任务 */
    public Response<Long> runManual(ScheduledTask task) {
        try {
            long sessionId = executeTask(task, ScheduleTriggerEnum.MANUAL.getCode(), null, true);
            return Response.ofSuccess(sessionId);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /* 执行任务启动主流程：参数校验、会话状态互斥、会话复用/新建、日志与消息提交 */
    private long executeTask(ScheduledTask task, String triggerType, Date slotAt, boolean manual) {
        boolean scheduledLike = !ScheduleTriggerEnum.MANUAL.getCode().equals(triggerType);
        // 定时/过期触发不执行停用任务；手动运行不受启停状态限制
        if (scheduledLike && task.getTriggerEnabled() != 1) {
            return 0;
        }
        Agent agent = resolveAgent(task);
        // Agent 不存在或未发布：记录失败日志并结束
        String invalidReason = invalidReasonOf(task, agent);
        if (StringTool.isNotBlank(invalidReason)) {
            return skipWithoutRun(task, invalidReason, ScheduleLogStatusEnum.FAILED.getCode(), triggerType, slotAt, manual);
        }
        // 同一计划时刻已有日志：幂等去重，直接返回
        if (slotAt != null && scheduledLogMapper.hasLog(task.getId(), slotAt) > 0) {
            return 0;
        }
        boolean canForce = scheduledLike && ScheduleSessionModeEnum.REUSE.getCode().equals(task.getHandleSessionMode())
                && ScheduleBlockPolicyEnum.FORCE.getCode().equals(task.getHandleSessionBlockPolicy());

        // 单任务互斥：通过任务关联会话状态判断
        Session linkedSession = task.getHandleLastSessionId() > 0
                ? sessionService.load(task.getHandleLastSessionId()) : null;
        if (linkedSession != null && SessionStatusEnum.RUNNING.getCode().equals(linkedSession.getStatus())) {
            if (canForce) {
                try {
                    chatService.stop(linkedSession.getId());
                } catch (Exception e) {
                    logger.warn("强制调度终止会话失败, taskId={}, sessionId={}, err={}",
                            task.getId(), linkedSession.getId(), e.getMessage());
                }
                linkedSession = null;
            } else {
                return skipWithoutRun(task,
                        I18nUtil.getString("schedule_log_already_running"),
                        ScheduleLogStatusEnum.SKIPPED.getCode(), triggerType, slotAt, manual);
            }
        }

        // 复用会话校验：仅当关联会话非运行状态时按复用规则判断
        Session session = linkedSession != null ? reusableSession(task) : null;
        if (session == null) {
            Response<Session> created = sessionService.createScheduled(agent.getId(), task.getVisitorId(),
                    task.getName(), task.getId());
            // 新建会话失败：记录失败
            if (!created.isSuccess()) {
                return skipWithoutRun(task, created.getMsg(), ScheduleLogStatusEnum.FAILED.getCode(),
                        triggerType, slotAt, manual);
            }
            session = created.getData();
        }

        Long logId = insertRunningLog(task, triggerType, slotAt, session.getId());
        // 日志写入冲突（计划时刻重复）或失败：放弃本次
        if (logId == null || logId <= 0) {
            return 0;
        }

        // 更新任务复用会话引用
        scheduledTaskMapper.markRunResult(task.getId(), null, session.getId());

        long msgId;
        try {
            msgId = sessionService.openRound(session, task.getHandlePrompt(), List.of(), true);
        } catch (Exception e) {
            // 打开会话轮次失败：日志置失败
            finishFailed(logId, task, session.getId(), e.getMessage());
            throw new IllegalStateException(e.getMessage(), e);
        }
        try {
            chatTool.submit(msgId, task.getAgentId(), session.getId(), task.getHandlePrompt());
        } catch (Exception e) {
            // 投递生成失败：尝试标记消息/会话失败，并回写日志失败
            try {
                sessionService.fail(msgId, session.getId());
            } catch (Exception ignored) {
            }
            finishFailed(logId, task, session.getId(), e.getMessage());
            throw new IllegalStateException(e.getMessage(), e);
        }
        return session.getId();
    }

    // ==================== 辅助 ====================

    /* 提交失败后更新日志为失败并回写会话引用 */
    private void finishFailed(Long logId, ScheduledTask task, long sessionId, String error) {
        String reason = StringTool.isBlank(error) ? I18nUtil.getString("schedule_error_run_failed") : error;
        finishLog(logId, ScheduleLogStatusEnum.FAILED.getCode(), truncate(reason));
        scheduledTaskMapper.markRunResult(task.getId(), null, sessionId);
    }

    /* 错过判定阈值换算为毫秒 */
    private long missedThresholdMillis() {
        return missedThresholdSeconds * 1000L;
    }

    /* 按任务 AgentID 查询执行 Agent */
    private Agent resolveAgent(ScheduledTask task) {
        try {
            return agentMapper.load(task.getAgentId());
        } catch (Exception e) {
            return null;
        }
    }

    /* 校验 Agent 是否可用于执行：不存在或未发布均视为不可执行 */
    private String invalidReasonOf(ScheduledTask task, Agent agent) {
        if (agent == null) {
            return I18nUtil.getString("schedule_error_agent_missing");
        }
        if (agent.getPublishStatus() != 1) {
            return I18nUtil.getString("schedule_error_agent_unpublished");
        }
        return "";
    }

    /* 获取可复用的上次会话；不满足复用条件返回 null */
    private Session reusableSession(ScheduledTask task) {
        if (!ScheduleSessionModeEnum.REUSE.getCode().equals(task.getHandleSessionMode())
                || task.getHandleLastSessionId() <= 0) {
            return null;
        }
        Session session = sessionService.load(task.getHandleLastSessionId());
        if (session == null
                || session.getAgentId() != task.getAgentId()
                || !StringTool.equals(session.getVisitorId(), task.getVisitorId())
                || !SessionTriggerEnum.SCHEDULE.getCode().equals(session.getTriggerType())
                || session.getScheduleTaskId() != task.getId()) {
            return null;
        }
        return session;
    }

    /* 未实际启动时写入跳过/失败日志 */
    private long skipWithoutRun(ScheduledTask task, String reason, String status,
                                String source, Date slotAt, boolean manual) {
        String message = StringTool.isBlank(reason) ? I18nUtil.getString("schedule_error_run_failed") : reason;
        insertSkipLog(task, source, slotAt, status, message);
        if (manual) {
            throw new IllegalStateException(message);
        }
        return 0;
    }

    /* 写入运行中日志；返回日志ID，同一计划时刻已存在日志时返回 0 */
    private Long insertRunningLog(ScheduledTask task, String triggerType, Date slotAt, long sessionId) {
        ScheduledLog log = new ScheduledLog();
        log.setVisitorId(task.getVisitorId());
        log.setAgentId(task.getAgentId());
        log.setTaskId(task.getId());
        log.setTriggerType(triggerType);
        log.setTriggerSlotAt(slotAt);
        log.setHandleStatus(ScheduleLogStatusEnum.RUNNING.getCode());
        log.setHandleSessionId(sessionId);
        log.setHandleError("");
        try {
            scheduledLogMapper.insert(log);
            return log.getId();
        } catch (Exception duplicate) {
            logger.warn("定时任务计划时刻重复, taskId={}, slotAt={}", task.getId(), slotAt);
            return 0L;
        }
    }

    /* 写入跳过或失败日志；同一计划时刻已记录时忽略 */
    private void insertSkipLog(ScheduledTask task, String source, Date slotAt, String status, String reason) {
        ScheduledLog log = new ScheduledLog();
        log.setVisitorId(task.getVisitorId());
        log.setAgentId(task.getAgentId());
        log.setTaskId(task.getId());
        log.setTriggerType(source);
        log.setTriggerSlotAt(slotAt);
        log.setHandleStatus(status);
        log.setHandleSessionId(0);
        log.setHandleError(truncate(reason));
        try {
            scheduledLogMapper.insert(log);
        } catch (Exception duplicate) {
            // 同一计划时刻已记录，忽略
        }
    }

    /* 更新日志最终状态与错误信息 */
    private void finishLog(long logId, String status, String error) {
        scheduledLogMapper.finish(logId, status, error == null ? "" : error);
    }

    /* 截断日志错误文本到最大长度 */
    private static String truncate(String value) {
        if (value == null) {
            return "";
        }
        return value.length() > ScheduleConstant.LOG_ERROR_MAX_LENGTH
                ? value.substring(0, ScheduleConstant.LOG_ERROR_MAX_LENGTH) : value;
    }

}
