package com.xxl.ai.api.business.schedule.model.dto;

/**
 * 定时任务运行日志 DTO
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduledLogDTO {

    private long id;                /* 日志ID */
    private long taskId;            /* 关联任务ID */
    private String taskName;        /* 关联任务名称（联查字段） */
    private String visitorId;       /* 触发时访客标识快照 */
    private long agentId;           /* 触发时 AgentID 快照 */
    private String agentName;       /* 关联 Agent 名称（联查字段） */
    private String triggerType;     /* 触发方式：schedule-定时、manual-立即运行、expired-过期补偿 */
    private String triggerSlotAt;   /* 计划触发时刻，立即运行为 null */
    private String handleStatus;    /* 运行状态：running/success/skipped/failed */
    private long handleSessionId;   /* 实际会话ID，跳过/失败为 0 */
    private String sessionTitle;    /* 关联会话标题（联查字段） */
    private String handleError;     /* 失败或跳过原因 */
    private String addTime;         /* 触发时间 */
    private String updateTime;      /* 更新时间 */

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public long getTaskId() {
        return taskId;
    }

    public void setTaskId(long taskId) {
        this.taskId = taskId;
    }

    public String getTaskName() {
        return taskName;
    }

    public void setTaskName(String taskName) {
        this.taskName = taskName;
    }

    public String getVisitorId() {
        return visitorId;
    }

    public void setVisitorId(String visitorId) {
        this.visitorId = visitorId;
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

    public String getTriggerType() {
        return triggerType;
    }

    public void setTriggerType(String triggerType) {
        this.triggerType = triggerType;
    }

    public String getTriggerSlotAt() {
        return triggerSlotAt;
    }

    public void setTriggerSlotAt(String triggerSlotAt) {
        this.triggerSlotAt = triggerSlotAt;
    }

    public String getHandleStatus() {
        return handleStatus;
    }

    public void setHandleStatus(String handleStatus) {
        this.handleStatus = handleStatus;
    }

    public long getHandleSessionId() {
        return handleSessionId;
    }

    public void setHandleSessionId(long handleSessionId) {
        this.handleSessionId = handleSessionId;
    }

    public String getSessionTitle() {
        return sessionTitle;
    }

    public void setSessionTitle(String sessionTitle) {
        this.sessionTitle = sessionTitle;
    }

    public String getHandleError() {
        return handleError;
    }

    public void setHandleError(String handleError) {
        this.handleError = handleError;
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

}
