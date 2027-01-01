package com.xxl.ai.api.business.schedule.model.entity;

import java.util.Date;

/**
 * 定时任务实体
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduledTask {

    private long id;                           /* 任务ID */
    private String visitorId;                  /* 访客标识，任务归属之一 */
    private String name;                       /* 任务名称，作为任务会话标题 */
    private String handlePrompt;               /* 任务指令 */
    private long agentId;                      /* 执行 AgentID，同时用于定位所属空间 */
    private String triggerExpression;          /* 7 段触发表达式：秒 分 时 日 月 周 年 */
    private String handleSessionMode;          /* 会话方式：new-新建、reuse-复用 */
    private String handleSessionBlockPolicy;   /* 会话阻塞策略：skip-本次忽略、force-强制执行 */
    private String triggerExpiredPolicy;       /* 调度过期策略：ignore-忽略、runOnce-立即执行一次 */
    private int handleTimeoutMinutes;          /* 任务超时分钟数，0 表示不限时 */
    private int triggerEnabled;                /* 是否启用：1-启用、0-停用 */
    private Date triggerLastAt;                /* 调度水位：最近一次已处理计划时刻 */
    private long handleLastSessionId;          /* 当前复用会话ID，0 表示无 */
    private Date addTime;                      /* 新增时间 */
    private Date updateTime;                   /* 更新时间 */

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

    public long getHandleLastSessionId() {
        return handleLastSessionId;
    }

    public void setHandleLastSessionId(long handleLastSessionId) {
        this.handleLastSessionId = handleLastSessionId;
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
