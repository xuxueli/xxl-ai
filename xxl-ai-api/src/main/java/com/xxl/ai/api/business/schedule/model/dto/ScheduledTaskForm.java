package com.xxl.ai.api.business.schedule.model.dto;

/**
 * 定时任务保存入参（管理端）
 *
 * @author xxl-ai 2026-01-01
 */
public class ScheduledTaskForm {

    private String uuid;                       /* 访问 UUID（用户端公开接口使用） */
    private long id;                           /* 任务ID，新增时为 0 或不传 */
    private String visitorId;                  /* 访客标识 */
    private String name;                       /* 任务名称 */
    private String handlePrompt;               /* 任务指令 */
    private long agentId;                      /* 执行 AgentID（管理端传入；用户端由服务端覆盖） */
    private String triggerExpression;          /* 7 段触发表达式：秒 分 时 日 月 周 年 */
    private String handleSessionMode;          /* 会话方式：new-新建、reuse-复用 */
    private String handleSessionBlockPolicy;   /* 会话阻塞策略：skip-本次忽略、force-强制执行 */
    private String triggerExpiredPolicy;       /* 调度过期策略：ignore-忽略、runOnce-立即执行一次 */
    private int handleTimeoutMinutes;          /* 任务超时分钟数，0 表示不限时 */
    private boolean triggerEnabled;            /* 是否启用：true-启用、false-停用 */

    public String getUuid() {
        return uuid;
    }

    public void setUuid(String uuid) {
        this.uuid = uuid;
    }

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

    public boolean isTriggerEnabled() {
        return triggerEnabled;
    }

    public void setTriggerEnabled(boolean triggerEnabled) {
        this.triggerEnabled = triggerEnabled;
    }

}
