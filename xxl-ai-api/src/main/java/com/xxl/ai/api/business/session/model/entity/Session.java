package com.xxl.ai.api.business.session.model.entity;

import java.util.Date;

/**
 * 会话实体（归属某访客，持有实时状态与指标快照）
 *
 * @author xxl-ai 2026-09-05
 */
public class Session {

    private long id;            /* 会话ID */
    private long agentId;       /* AgentID */
    private String visitorId;   /* 访客标识 */
    private String title;       /* 会话标题 */
    private String status;      /* 会话状态：idle/running/completed/failed/aborted */
    private String triggerType; /* 触发来源：manual/schedule */
    private long scheduleTaskId; /* 关联定时任务ID，0表示非任务会话 */
    private String metricsJson; /* 会话指标快照（JSON） */
    private String contextJson; /* 最近上下文快照（JSON） */
    private Date addTime;       /* 新增时间 */
    private Date updateTime;    /* 更新时间 */

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public long getAgentId() {
        return agentId;
    }

    public void setAgentId(long agentId) {
        this.agentId = agentId;
    }

    public String getVisitorId() {
        return visitorId;
    }

    public void setVisitorId(String visitorId) {
        this.visitorId = visitorId;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getTriggerType() {
        return triggerType;
    }

    public void setTriggerType(String triggerType) {
        this.triggerType = triggerType;
    }

    public long getScheduleTaskId() {
        return scheduleTaskId;
    }

    public void setScheduleTaskId(long scheduleTaskId) {
        this.scheduleTaskId = scheduleTaskId;
    }

    public String getMetricsJson() {
        return metricsJson;
    }

    public void setMetricsJson(String metricsJson) {
        this.metricsJson = metricsJson;
    }

    public String getContextJson() {
        return contextJson;
    }

    public void setContextJson(String contextJson) {
        this.contextJson = contextJson;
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
