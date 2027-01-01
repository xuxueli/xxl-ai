package com.xxl.ai.api.business.schedule.model.dto;

import java.util.Date;

/**
 * 定时任务展示 DTO
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduledTaskDTO {

    private long id;                           /* 任务ID */
    private String visitorId;                  /* 访客标识 */
    private String name;                       /* 任务名称 */
    private String handlePrompt;               /* 任务指令 */
    private long agentId;                      /* 执行 AgentID */
    private String agentName;                  /* 关联 Agent 名称（联查字段） */
    private String triggerExpression;          /* 7 段触发表达式 */
    private String handleSessionMode;          /* 会话方式：new-新建、reuse-复用 */
    private String handleSessionBlockPolicy;   /* 会话阻塞策略：skip-本次忽略、force-强制执行 */
    private String triggerExpiredPolicy;       /* 调度过期策略：ignore-忽略、runOnce-立即执行一次 */
    private int handleTimeoutMinutes;          /* 任务超时分钟数，0 表示不限时 */
    private int triggerEnabled;                /* 是否启用：1-启用、0-停用 */
    private Date triggerLastAt;                /* 下次执行时间 */
    private String addTime;                    /* 新增时间 */
    private String updateTime;                 /* 更新时间 */
    private String nextRunAt;                  /* 下次计划触发时间（计算字段） */

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public String getVisitorId() {
        return visitorId;
    }

    public void setVisitorId(String visitorId) {
        this.visitorId = visitorId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getHandlePrompt() {
        return handlePrompt;
    }

    public void setHandlePrompt(String handlePrompt) {
        this.handlePrompt = handlePrompt;
    }

    public long getAgentId() {
        return agentId;
    }

    public void setAgentId(long agentId) {
        this.agentId = agentId;
    }

    public String getAgentName() {
        return agentName;
    }

    public void setAgentName(String agentName) {
        this.agentName = agentName;
    }

    public String getTriggerExpression() {
        return triggerExpression;
    }

    public void setTriggerExpression(String triggerExpression) {
        this.triggerExpression = triggerExpression;
    }

    public String getHandleSessionMode() {
        return handleSessionMode;
    }

    public void setHandleSessionMode(String handleSessionMode) {
        this.handleSessionMode = handleSessionMode;
    }

    public String getHandleSessionBlockPolicy() {
        return handleSessionBlockPolicy;
    }

    public void setHandleSessionBlockPolicy(String handleSessionBlockPolicy) {
        this.handleSessionBlockPolicy = handleSessionBlockPolicy;
    }

    public String getTriggerExpiredPolicy() {
        return triggerExpiredPolicy;
    }

    public void setTriggerExpiredPolicy(String triggerExpiredPolicy) {
        this.triggerExpiredPolicy = triggerExpiredPolicy;
    }

    public int getHandleTimeoutMinutes() {
        return handleTimeoutMinutes;
    }

    public void setHandleTimeoutMinutes(int handleTimeoutMinutes) {
        this.handleTimeoutMinutes = handleTimeoutMinutes;
    }

    public int getTriggerEnabled() {
        return triggerEnabled;
    }

    public void setTriggerEnabled(int triggerEnabled) {
        this.triggerEnabled = triggerEnabled;
    }

    public Date getTriggerLastAt() {
        return triggerLastAt;
    }

    public void setTriggerLastAt(Date triggerLastAt) {
        this.triggerLastAt = triggerLastAt;
    }

    public String getAddTime() {
        return addTime;
    }

    public void setAddTime(String addTime) {
        this.addTime = addTime;
    }

    public String getUpdateTime() {
        return updateTime;
    }

    public void setUpdateTime(String updateTime) {
        this.updateTime = updateTime;
    }

    public String getNextRunAt() {
        return nextRunAt;
    }

    public void setNextRunAt(String nextRunAt) {
        this.nextRunAt = nextRunAt;
    }

}
