package com.xxl.ai.api.business.session.model.dto;

import com.xxl.ai.api.business.session.model.vo.SessionContext;
import com.xxl.ai.api.business.session.model.vo.SessionMetrics;

/**
 * 会话 展示DTO（管理端列表，含所属 Agent 名称与状态快照）
 *
 * @author xxl-ai 2026-09-19
 */
public class SessionDTO {

    private long id;                /* 会话ID */
    private long agentId;           /* AgentID */
    private String agentName;       /* Agent名称 */
    private String agentUuid;       /* Agent发布UUID（工作区文件地址使用） */
    private String visitorId;       /* 访客标识 */
    private String title;           /* 会话标题 */
    private String status;          /* 会话状态 */
    private SessionMetrics metrics; /* 指标快照 */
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

    public String getAgentName() {
        return agentName;
    }

    public void setAgentName(String agentName) {
        this.agentName = agentName;
    }

    public String getAgentUuid() {
        return agentUuid;
    }

    public void setAgentUuid(String agentUuid) {
        this.agentUuid = agentUuid;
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

    /** MyBatis 结果映射：metrics_json → 指标快照 */
    public void setMetricsJson(String metricsJson) {
        this.metrics = SessionMetrics.parse(metricsJson);
    }

    /** MyBatis 结果映射：context_json → 上下文快照 */
    public void setContextJson(String contextJson) {
        this.context = SessionContext.parse(contextJson);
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
