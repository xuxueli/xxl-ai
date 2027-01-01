package com.xxl.ai.api.business.schedule.model.adaptor;

import com.xxl.ai.api.business.schedule.model.dto.ScheduleRedisTask;
import com.xxl.ai.api.business.schedule.model.entity.ScheduledTask;

import java.util.Date;

/**
 * 定时任务适配器（实体与调度缓存快照互转）
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduleAdaptor {

    private ScheduleAdaptor() {
    }

    /**
     * 任务实体 → Redis 调度缓存快照
     */
    public static ScheduleRedisTask toCacheTask(ScheduledTask task) {
        if (task == null) {
            return null;
        }
        ScheduleRedisTask cache = new ScheduleRedisTask();
        cache.setId(task.getId());
        cache.setVisitorId(task.getVisitorId());
        cache.setName(task.getName());
        cache.setHandlePrompt(task.getHandlePrompt());
        cache.setAgentId(task.getAgentId());
        cache.setTriggerExpression(task.getTriggerExpression());
        cache.setHandleSessionMode(task.getHandleSessionMode());
        cache.setHandleSessionBlockPolicy(task.getHandleSessionBlockPolicy());
        cache.setTriggerExpiredPolicy(task.getTriggerExpiredPolicy());
        cache.setHandleTimeoutMinutes(task.getHandleTimeoutMinutes());
        cache.setTriggerEnabled(task.getTriggerEnabled());
        cache.setTriggerLastAt(task.getTriggerLastAt() == null ? 0 : task.getTriggerLastAt().getTime());
        cache.setHandleLastSessionId(task.getHandleLastSessionId());
        cache.setAddTime(task.getAddTime() == null ? 0 : task.getAddTime().getTime());
        return cache;
    }

    /**
     * Redis 调度缓存快照 → 任务实体
     */
    public static ScheduledTask toTask(ScheduleRedisTask cache) {
        if (cache == null) {
            return null;
        }
        ScheduledTask task = new ScheduledTask();
        task.setId(cache.getId());
        task.setVisitorId(cache.getVisitorId());
        task.setName(cache.getName());
        task.setHandlePrompt(cache.getHandlePrompt());
        task.setAgentId(cache.getAgentId());
        task.setTriggerExpression(cache.getTriggerExpression());
        task.setHandleSessionMode(cache.getHandleSessionMode());
        task.setHandleSessionBlockPolicy(cache.getHandleSessionBlockPolicy());
        task.setTriggerExpiredPolicy(cache.getTriggerExpiredPolicy());
        task.setHandleTimeoutMinutes(cache.getHandleTimeoutMinutes());
        task.setTriggerEnabled(cache.getTriggerEnabled());
        task.setTriggerLastAt(cache.getTriggerLastAt() > 0 ? new Date(cache.getTriggerLastAt()) : null);
        task.setHandleLastSessionId(cache.getHandleLastSessionId());
        task.setAddTime(cache.getAddTime() > 0 ? new Date(cache.getAddTime()) : null);
        return task;
    }

}
