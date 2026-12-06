package com.xxl.ai.api.business.session.model.entity;

import java.util.Date;

/**
 * 会话事件实体（模型步骤 / 工具调用 / 提示 / 错误，只挂助手消息）
 *
 * @author xxl-ai 2026-12-06
 */
public class SessionEvent {

    private long id;            /* 事件ID（同时作为指标水位） */
    private long sessionId;     /* 会话ID */
    private long messageId;     /* 所属助手消息ID */
    private String eventType;   /* 事件类型：model/tool/notice/retry/error */
    private String status;      /* 事件状态：running/success/error/aborted */
    private int stepNo;         /* 一轮内逻辑模型步骤（仅真实模型响应计步） */
    private String notice;      /* notice/retry 提示文本 */
    private String error;       /* error 错误文本 */
    private String llmData;     /* 模型步骤数据（JSON） */
    private String toolData;    /* 工具调用数据（JSON） */
    private String tokenData;   /* Token 数据（JSON） */
    private long durationMs;    /* 步骤/工具耗时（毫秒） */
    private Date startedAt;     /* 事件开始时间 */
    private Date endedAt;       /* 事件结束时间 */
    private Date addTime;       /* 新增时间 */
    private Date updateTime;    /* 更新时间 */

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public long getSessionId() {
        return sessionId;
    }

    public void setSessionId(long sessionId) {
        this.sessionId = sessionId;
    }

    public long getMessageId() {
        return messageId;
    }

    public void setMessageId(long messageId) {
        this.messageId = messageId;
    }

    public String getEventType() {
        return eventType;
    }

    public void setEventType(String eventType) {
        this.eventType = eventType;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public int getStepNo() {
        return stepNo;
    }

    public void setStepNo(int stepNo) {
        this.stepNo = stepNo;
    }

    public String getNotice() {
        return notice;
    }

    public void setNotice(String notice) {
        this.notice = notice;
    }

    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
    }

    public String getLlmData() {
        return llmData;
    }

    public void setLlmData(String llmData) {
        this.llmData = llmData;
    }

    public String getToolData() {
        return toolData;
    }

    public void setToolData(String toolData) {
        this.toolData = toolData;
    }

    public String getTokenData() {
        return tokenData;
    }

    public void setTokenData(String tokenData) {
        this.tokenData = tokenData;
    }

    public long getDurationMs() {
        return durationMs;
    }

    public void setDurationMs(long durationMs) {
        this.durationMs = durationMs;
    }

    public Date getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(Date startedAt) {
        this.startedAt = startedAt;
    }

    public Date getEndedAt() {
        return endedAt;
    }

    public void setEndedAt(Date endedAt) {
        this.endedAt = endedAt;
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
