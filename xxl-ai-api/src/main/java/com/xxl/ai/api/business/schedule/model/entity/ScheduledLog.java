package com.xxl.ai.api.business.schedule.model.entity;

import java.util.Date;

/**
 * 定时任务运行日志实体
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduledLog {

    private long id;                 /* 日志ID */
    private String visitorId;        /* 触发时访客标识快照 */
    private long agentId;            /* 触发时 AgentID 快照 */
    private long taskId;             /* 关联任务ID */
    private String triggerType;      /* 触发方式：schedule-定时、manual-立即运行、expired-过期补偿 */
    private Date triggerSlotAt;      /* 计划触发时刻，立即运行为 null */
    private String handleStatus;     /* 运行状态：running/success/skipped/failed */
    private long handleSessionId;    /* 实际会话ID，跳过/失败为 0 */
    private String handleRunToken;   /* 分布式运行锁令牌，用于按令牌释放运行锁 */
    private String handleError;      /* 失败或跳过原因 */
    private Date addTime;            /* 触发时间（实际写入时间） */
    private Date updateTime;         /* 更新时间 */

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

    public long getAgentId() {
        return agentId;
    }

    public void setAgentId(long agentId) {
        this.agentId = agentId;
    }

    public long getTaskId() {
        return taskId;
    }

    public void setTaskId(long taskId) {
        this.taskId = taskId;
    }

    public String getTriggerType() {
        return triggerType;
    }

    public void setTriggerType(String triggerType) {
        this.triggerType = triggerType;
    }

    public Date getTriggerSlotAt() {
        return triggerSlotAt;
    }

    public void setTriggerSlotAt(Date triggerSlotAt) {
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

    public String getHandleRunToken() {
        return handleRunToken;
    }

    public void setHandleRunToken(String handleRunToken) {
        this.handleRunToken = handleRunToken;
    }

    public String getHandleError() {
        return handleError;
    }

    public void setHandleError(String handleError) {
        this.handleError = handleError;
    }

    public Date getAddTime() {
        return addTime;
    }

    public void setAddTime(Date addTime) {
        this.addTime = addTime;
    }

    public Date getUpdateTime() {
        return updateTime;
    }

    public void setUpdateTime(Date updateTime) {
        this.updateTime = updateTime;
    }

}
