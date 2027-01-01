package com.xxl.ai.api.business.schedule.scheduler;

import com.google.gson.Gson;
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
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 定时任务数据同步 Tool：循环线程，每 30s 检测一次，同步生效任务列表缓存
 *
 * <p>处理逻辑：
 * <pre>
 * 1. CyclicThread 每 30s 检测一次
 * 2. 读取上次更新时间 xxl:ai:schedule:tasks:update-time
 *    ├─ 30s 内已更新：随机 sleep 30~40s 后返回，避免多节点重复同步
 *    └─ 未更新或已超过 30s：
 *         1) 查询最新启用任务列表
 *         2) 写入任务缓存 xxl:ai:schedule:tasks（TTL 90s）
 *         3) 更新上次更新时间 xxl:ai:schedule:tasks:update-time
 * </pre>
 *
 * @author xxl-ai 2026-01-01
 */
@Component
public class ScheduleDataSyncTool implements SmartLifecycle {

    private static final Logger logger = LoggerFactory.getLogger(ScheduleDataSyncTool.class);                     /* 日志打印 */
    private static final Gson GSON = new Gson();                                                                  /* JSON 序列化器 */

    private static final String CACHE_KEY = "xxl:ai:schedule:tasks";                                              /* 生效任务列表缓存（String JSON） */
    private static final String UPDATE_TIME_KEY = "xxl:ai:schedule:tasks:update-time";                            /* 缓存上次更新时间（毫秒时间戳） */
    private static final long CACHE_TTL_SECONDS = 90;                                                             /* 任务缓存 TTL（秒） */
    private static final long RANDOM_SLEEP_EXTRA_MILLIS = 10_000L;                                                /* 随机休眠上限增量（毫秒） */

    @Value("${xxl-ai.schedule.sync-interval:30}")
    private int syncIntervalSeconds;                                                                              /* 数据同步检测间隔（秒） */

    @Resource
    private ScheduledTaskMapper scheduledTaskMapper;                                                              /* 任务 Mapper */
    @Resource
    private StringRedisTemplate stringRedisTemplate;                                                              /* Redis 字符串模板 */

    private CyclicThread cyclicThread;                                                                            /* 数据同步循环线程 */

    /* 启动：拉起数据同步循环线程 */
    @Override
    public void start() {
        cyclicThread = new CyclicThread("xxl-ai-schedule-sync", true, this::syncTasks, syncIntervalSeconds * 1000L);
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

    /* 数据同步检测：30s 内更新过则随机休眠，否则刷新任务列表缓存与更新时间 */
    private void syncTasks() {
        long now = System.currentTimeMillis();
        long intervalMillis = syncIntervalSeconds * 1000L;
        try {
            Long lastUpdateAt = parseUpdateTime(stringRedisTemplate.opsForValue().get(UPDATE_TIME_KEY));
            // 同步间隔内已有节点更新过：随机退避，避免多节点重复刷新缓存
            if (lastUpdateAt != null && now - lastUpdateAt < intervalMillis) {
                sleepRandom(intervalMillis, intervalMillis + RANDOM_SLEEP_EXTRA_MILLIS);
                return;
            }
            List<ScheduledTask> tasks = scheduledTaskMapper.listEnabledForCache();
            // 任务快照转换为调度缓存结构
            List<ScheduleRedisTask> snapshots = new ArrayList<>();
            if (tasks != null) {
                for (ScheduledTask task : tasks) {
                    snapshots.add(ScheduleAdaptor.toCacheTask(task));
                }
            }
            stringRedisTemplate.opsForValue().set(CACHE_KEY, GSON.toJson(snapshots),
                    Duration.ofSeconds(CACHE_TTL_SECONDS));
            stringRedisTemplate.opsForValue().set(UPDATE_TIME_KEY, String.valueOf(System.currentTimeMillis()));
        } catch (InterruptedException e) {
            // 线程停止或随机退避被中断：保留中断标记并结束本轮
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            logger.warn("定时任务数据同步异常, err={}", e.getMessage());
        }
    }

    /* 解析上次更新时间，缺失或非法返回 null */
    private static Long parseUpdateTime(String value) {
        // 缺失值视为未更新
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Long.parseLong(value.trim());
        } catch (Exception e) {
            // 非法时间戳按未更新处理，触发一次刷新
            return null;
        }
    }

    /* 在 [minMillis, maxMillis] 区间内随机休眠 */
    private static void sleepRandom(long minMillis, long maxMillis) throws InterruptedException {
        long millis = ThreadLocalRandom.current().nextLong(minMillis, maxMillis + 1);
        Thread.sleep(millis);
    }

}
