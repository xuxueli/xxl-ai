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
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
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
 * 2. 读取本地任务快照（ScheduleDataSyncTool 维护）
 * 3. 遍历启用任务：维护任务状态与下次执行时间
 *    - Cron 非法 / 算不出下次执行时间：停用任务并记录异常
 *    - 下次执行时间已到或 5s 内即将到点：推入时间轮；已过期超过阈值走过期策略
 *    - 计算新的下次执行时间写回任务对象
 * 4. 所有任务处理完，分批批量更新有变化的任务到 DB
 * </pre>
 *
 * <p>时间轮 + 线程池（xxl-ai.schedule.executor-threads）：
 * <pre>
 * 到点触发任务执行：校验 Agent、计划时刻幂等、会话状态互斥、
 * 复用/新建会话、skip/force 阻塞策略、写运行日志、提交对话生成
 * </pre>
 *
 * @author xxl-ai 2026-01-01
 */
@Component
public class ScheduleDispatchTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ScheduleDispatchTool.class);                     /* 日志打印 */
    private static final long DISPATCH_LOOKAHEAD_MILLIS = 5000L;                                                  /* 提前装入时间轮的触发窗口（毫秒） */
    private static final int DB_BATCH_SIZE = 200;                                                                 /* 批量更新 DB 每批条数 */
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
    private ScheduleDataSyncTool scheduleDataSyncTool;                                                           /* 任务数据同步 Tool，提供本地任务快照查询 */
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

    private final String instanceId = UUIDTool.getSimpleUUID();                                                 /* 当前实例标识，用作主节点锁持有者 */
    private TimeWheel timeWheel;                                                                                /* 触发时间轮：60 槽位，每槽 1 秒 */
    private ExecutorService taskExecutor;                                                                       /* 任务执行线程池 */
    private final AtomicInteger workerIndex = new AtomicInteger(1);                                   /* 执行线程编号 */
    private CyclicThread cyclicThread;                                                                          /* 调度循环线程 */

    /* 启动：初始化执行线程池、时间轮，并拉起调度循环线程 */
    @Override
    public void start() {
        // 线程池大小可配置，默认 10 个线程；队列容量为 TASK_QUEUE_CAPACITY，队列满则拒绝提交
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

        // 调度循环线程：每 tickIntervalMillis 从本地任务快照找出待执行任务，装入时间轮并处理错过触发
        cyclicThread = new CyclicThread("xxl-ai-schedule-dispatch", true, this::dispatch, tickIntervalMillis, true);
        cyclicThread.start();
        logger.info("定时任务调度 Tool 启动, instanceId={}, executorThreads={}", instanceId, executorThreads);
    }

    /* 停止：关闭调度循环线程、时间轮与执行线程池 */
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

    /* 调度主循环：找出待执行任务推入时间轮，收集有变化的任务，最后分批写回 DB */
    private void dispatch() {

        // 1、抢主节点锁：没抢到直接结束本轮
        Boolean locked = stringRedisTemplate.opsForValue().setIfAbsent(LEADER_KEY, instanceId, Duration.ofMillis(LEADER_TTL_MILLIS));
        if (!Boolean.TRUE.equals(locked)) {
            return;
        }
        long now = System.currentTimeMillis();
        try {

            // 2、任务数据加载
            // 读取本地任务快照
            List<ScheduledTask> tasks = scheduleDataSyncTool.getAllTasks();
            // 记录本轮有变化的任务，最后分批批量写回 DB
            List<ScheduledTask> changedTasks = new ArrayList<>();

            for (ScheduledTask task : tasks) {
                // 2.1、只处理启用任务
                if (task.getTriggerEnabled() != 1) {
                    continue;
                }

                // 2.2、Cron 非法：停用任务并记录异常
                String normalized = CronTool.normalize(task.getTriggerExpression());
                if (normalized.isEmpty()) {
                    logger.warn("定时任务 Cron 非法, 停止调度, taskId={}, expression={}", task.getId(), task.getTriggerExpression());

                    task.setTriggerEnabled(0);
                    task.setTriggerLastAt(null);
                    changedTasks.add(task);
                    continue;
                }
                Date nextAt = task.getTriggerLastAt();
                // 2.3、下次执行时间为空：按表达式计算
                if (nextAt == null) {
                    nextAt = CronTool.nextRun(normalized, now);

                    // 计算不到下次执行时间：停用任务并记录异常
                    if (nextAt == null) {
                        logger.warn("定时任务无法计算下次执行时间, 停止调度, taskId={}, expression={}", task.getId(), task.getTriggerExpression());

                        task.setTriggerEnabled(0);
                        task.setTriggerLastAt(null);
                        changedTasks.add(task);
                        continue;
                    }

                    // 计算到下次执行时间：写回任务对象，等待下一轮调度
                    task.setTriggerLastAt(nextAt);
                    changedTasks.add(task);
                    continue;
                }

                // 2.4、下次执行时间在 5s 窗口外：本轮不处理
                if (nextAt.getTime() > now + DISPATCH_LOOKAHEAD_MILLIS) {
                    continue;
                }

                // 2.5、下次执行时间已到或进入 5s 窗口：处理
                if (nextAt.getTime() < now && now - nextAt.getTime() > missedThresholdMillis()) {
                    // 计划执行时间已超过错过阈值：按过期策略处理
                    handleMissed(task, nextAt);
                } else {
                    // 到点或 5s 内即将到点：提交时间轮，到点后由线程池回调 handleDueTask 执行
                    long slotTime = nextAt.getTime();
                    long executeTime = Math.max(slotTime, now + 1);
                    if (!timeWheel.submitTask(executeTime, () -> handleDueTask(task.getId(), slotTime))) {
                        logger.warn("定时任务装入时间轮失败, taskId={}, executeTime={}", task.getId(), executeTime);
                    }
                }

                // 2.6、计算新的下次执行时间
                Date following = CronTool.nextRun(normalized, Math.max(now, nextAt.getTime()));
                if (following == null) {
                    logger.warn("定时任务无后续执行时间, 停止调度, taskId={}, expression={}",
                            task.getId(), task.getTriggerExpression());
                    task.setTriggerEnabled(0);
                    task.setTriggerLastAt(null);
                } else {
                    task.setTriggerLastAt(following);
                }
                changedTasks.add(task);
            }

            // 3、所有任务处理完后，分批一次性更新 DB
            batchUpdateTasks(changedTasks);
        } catch (Throwable e) {
            logger.warn("定时任务调度异常, err={}", e.getMessage());
        } finally {
            stringRedisTemplate.delete(LEADER_KEY);
        }
    }

    /*
     * 时间轮到期回调（在线程池线程执行）：从本地任务快照取任务，
     * 校验启用状态后判断是否已错过：错过按过期策略处理，否则正常触发执行
     *
     * @param taskId 任务ID
     * @param runAt  计划执行时间（毫秒时间戳）
     */
    private void handleDueTask(long taskId, long runAt) {
        try {
            ScheduledTask task = scheduleDataSyncTool.getTask(taskId);
            if (task == null || task.getTriggerEnabled() != 1) {
                return;
            }
            long now = System.currentTimeMillis();
            if (now - runAt > missedThresholdMillis()) {
                handleMissed(task, new Date(runAt));
            } else {
                executeTask(task, ScheduleTriggerEnum.SCHEDULE.getCode(), new Date(runAt), false);
            }
        } catch (Exception e) {
            logger.warn("时间轮任务触发异常, taskId={}, err={}", taskId, e.getMessage());
        }
    }

    /*
     * 处理错过的任务执行：按任务过期策略处理
     * runOnce：按原计划时间异步补跑一次；ignore：记录跳过/失败日志
     *
     * @param task   错过的任务
     * @param slotAt 原本应执行的计划时间
     */
    private void handleMissed(ScheduledTask task, Date slotAt) {
        if (task == null || task.getTriggerEnabled() != 1) {
            return;
        }
        // 补跑策略：按原计划时刻异步提交时间轮执行
        if (ScheduleExpiredPolicyEnum.RUN_ONCE.getCode().equals(task.getTriggerExpiredPolicy())) {
            long executeTime = System.currentTimeMillis() + 1000L;
            if (!timeWheel.submitTask(executeTime,
                    () -> executeTask(
                            task,
                            ScheduleTriggerEnum.EXPIRED.getCode(),
                            slotAt,
                            false
                    ))) {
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

    /*
     * 把本轮调度中状态或下次执行时间有变化的任务，按 DB_BATCH_SIZE 分批批量更新到 DB
     *
     * @param changedTasks 本轮有变化的任务列表
     */
    private void batchUpdateTasks(List<ScheduledTask> changedTasks) {
        if (changedTasks.isEmpty()) {
            return;
        }
        for (int from = 0; from < changedTasks.size(); from += DB_BATCH_SIZE) {
            int to = Math.min(from + DB_BATCH_SIZE, changedTasks.size());
            List<ScheduledTask> batch = changedTasks.subList(from, to);
            try {
                scheduledTaskMapper.batchUpdateNextRun(batch);
            } catch (Exception e) {
                logger.warn("定时任务批量更新失败, size={}, err={}", batch.size(), e.getMessage());
            }
        }
    }

    // ==================== 主节点锁与任务关联会话状态判断 ====================

    /*
     * 判断任务关联会话是否仍在运行（用于单任务互斥、删除任务前停止会话）
     *
     * @param task 任务
     * @return true 表示关联会话处于 running 状态
     */
    public boolean isSessionRunning(ScheduledTask task) {
        if (task == null || task.getHandleLastSessionId() <= 0) {
            return false;
        }
        Session session = sessionService.load(task.getHandleLastSessionId());
        return session != null && SessionStatusEnum.RUNNING.getCode().equals(session.getStatus());
    }

    // ==================== 任务执行（管理端/用户端立即运行、定时/过期/补触发共用） ====================

    /*
     * 管理端/用户端“立即运行”：不经过时间轮，直接同步执行一次任务
     * 成功返回实际执行的任务会话ID；失败返回错误信息；不修改任务的下次执行时间
     *
     * @param task 要立即运行的任务
     * @return 成功时 data 为会话ID；失败时 msg 为失败原因
     */
    public Response<Long> runManual(ScheduledTask task) {
        try {
            long sessionId = executeTask(task, ScheduleTriggerEnum.MANUAL.getCode(), null, true);
            return Response.ofSuccess(sessionId);
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /*
     * 执行任务主流程（手动运行、定时触发、过期补跑共用）：
     * 校验任务与 Agent → 计划时刻幂等去重 → 通过关联会话状态做单任务互斥 →
     * 复用或新建会话 → 写运行日志 → 打开轮次并提交对话生成
     *
     * @param task        要执行的任务
     * @param triggerType 触发方式：manual / schedule / expired
     * @param slotAt      计划执行时间，手动运行为 null
     * @param manual      是否手动运行：手动失败直接抛异常，定时触发失败只记日志
     * @return 实际执行的任务会话ID，跳过/失败返回 0
     */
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

        // 更新任务复用会话引用（DB + 本地任务对象）
        scheduledTaskMapper.markRunResult(task.getId(), null, session.getId());
        task.setHandleLastSessionId(session.getId());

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

    /*
     * 任务提交失败收尾：运行日志置失败并写入原因，同时回写任务当前复用会话ID
     */
    private void finishFailed(Long logId, ScheduledTask task, long sessionId, String error) {
        String reason = StringTool.isBlank(error) ? I18nUtil.getString("schedule_error_run_failed") : error;
        finishLog(logId, ScheduleLogStatusEnum.FAILED.getCode(), truncate(reason));
        scheduledTaskMapper.markRunResult(task.getId(), null, sessionId);
        task.setHandleLastSessionId(sessionId);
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

    /*
     * 获取可复用的上次会话：任务需为 reuse 模式，且会话归属、触发类型、关联任务都匹配；
     * 不满足复用条件返回 null，后续会新建会话
     */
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

    /*
     * 未实际启动任务时的处理：写入跳过/失败日志；手动运行直接抛出失败原因，定时触发返回 0
     */
    private long skipWithoutRun(ScheduledTask task, String reason, String status,
                                String source, Date slotAt, boolean manual) {
        String message = StringTool.isBlank(reason) ? I18nUtil.getString("schedule_error_run_failed") : reason;
        insertSkipLog(task, source, slotAt, status, message);
        if (manual) {
            throw new IllegalStateException(message);
        }
        return 0;
    }

    /*
     * 写入运行中日志，返回日志ID；同一计划时刻已存在日志（唯一索引冲突）时返回 0
     */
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

    /*
     * 写入跳过或失败日志；同一计划时刻已记录时忽略
     */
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
