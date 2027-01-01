package com.xxl.ai.api.business.schedule.scheduler;

import com.xxl.ai.api.business.schedule.mapper.ScheduledTaskMapper;
import com.xxl.ai.api.business.schedule.model.adaptor.ScheduleAdaptor;
import com.xxl.ai.api.business.schedule.model.dto.ScheduleRedisTask;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;
import com.xxl.tool.concurrent.CyclicThread;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 定时任务数据同步 Tool：循环线程，每 30s 从 DB 查询全部任务（含停用），同步到本地内存 Map
 *
 * <p>处理逻辑：
 * <pre>
 * 1. CyclicThread 启动时立即执行一次，之后每 30s 时钟边界对齐执行一次
 * 2. 查询全部任务（含停用），转换为调度快照
 * 3. 整体替换本地 taskMap 快照
 * 4. 对外提供 getAllTasks() 全量查询、getTask(taskId) 按ID查询
 * </pre>
 *
 * @author xxl-ai 2026-01-01
 */
@Component
public class ScheduleDataSyncTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ScheduleDataSyncTool.class);                     /* 日志打印 */

    @Value("${xxl-ai.schedule.sync-interval:30}")
    private int syncIntervalSeconds;                                                                              /* 数据同步间隔（秒） */

    @Resource
    private ScheduledTaskMapper scheduledTaskMapper;                                                              /* 任务 Mapper */

    private volatile Map<Long, ScheduleRedisTask> taskMap = new ConcurrentHashMap<>();                            /* 本地任务快照：taskId → 任务 */
    private CyclicThread cyclicThread;                                                                            /* 数据同步循环线程 */

    /* 启动：拉起数据同步循环线程 */
    @Override
    public void start() {
        // CyclicThread 启动时立即执行一次，之后按 interval 时钟边界对齐执行
        cyclicThread = new CyclicThread(
                "xxl-ai-schedule-sync",
                true,
                this::syncTasks,
                syncIntervalSeconds * 1000L,
                true);
        cyclicThread.start();
        logger.info("定时任务数据同步 Tool 启动");
    }

    /* 停止：关闭数据同步线程 */
    @Override
    public void stop() {
        if (cyclicThread != null) {
            cyclicThread.stop();
        }
        logger.info("定时任务数据同步 Tool 已停止");
    }

    /* 返回运行状态（SmartLifecycle 约定） */
    @Override
    public boolean isRunning() {
        return cyclicThread != null && cyclicThread.isRunning();
    }

    /* 获取全部任务快照 */
    public List<ScheduleRedisTask> getAllTasks() {
        return new ArrayList<>(taskMap.values());
    }

    /* 按任务ID查询任务快照 */
    public ScheduleRedisTask getTask(long taskId) {
        return taskMap.get(taskId);
    }

    /* 从 DB 同步全部任务到本地快照 */
    private void syncTasks() {
        try {
            List<ScheduledTask> tasks = scheduledTaskMapper.listAllForCache();
            Map<Long, ScheduleRedisTask> next = new HashMap<>();
            if (tasks != null) {
                for (ScheduledTask task : tasks) {
                    next.put(task.getId(), ScheduleAdaptor.toCacheTask(task));
                }
            }
            taskMap = next;
        } catch (Exception e) {
            logger.warn("定时任务数据同步异常, err={}", e.getMessage());
        }
    }

}
