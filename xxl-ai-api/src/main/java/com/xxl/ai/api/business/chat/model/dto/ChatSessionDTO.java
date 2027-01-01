package com.xxl.ai.api.business.chat.model.dto;

import com.xxl.ai.api.business.session.model.vo.SessionContext;
import com.xxl.ai.api.business.session.model.vo.SessionMetrics;

/**
 * 公开会话 展示DTO（时间字段为格式化字符串）
 *
 * @author xxl-ai 2026-12-06
 */
public class ChatSessionDTO {

    private long id;                /* 会话ID */
    private long agentId;           /* AgentID */
    private String visitorId;       /* 访客标识 */
    private String title;           /* 会话标题 */
    private String status;          /* 会话状态：idle/running/completed/failed/aborted */
    private String triggerType;     /* 触发来源：manual/schedule */
    private SessionMetrics metrics; /* 会话指标快照 */
    private SessionContext context; /* 上下文快照 */
    private String addTime;         /* 新增时间（格式化字符串） */
    private String updateTime;      /* 更新时间（格式化字符串） */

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

    public SessionMetrics getMetrics() {
        return metrics;
    }

    public void setMetrics(SessionMetrics metrics) {
        this.metrics = metrics;
    }

    public SessionContext getContext() {
        return context;
    }

    public void setContext(SessionContext context) {
        this.context = context;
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
