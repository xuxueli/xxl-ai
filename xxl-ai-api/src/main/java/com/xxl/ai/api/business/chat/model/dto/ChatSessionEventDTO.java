package com.xxl.ai.api.business.chat.model.dto;

/**
 * 公开会话事件 展示DTO（时间字段为格式化字符串）
 *
 * @author xxl-ai 2026-12-06
 */
public class ChatSessionEventDTO {

    private long id;            /* 事件ID */
    private long sessionId;     /* 会话ID */
    private long messageId;     /* 消息ID */
    private String eventType;   /* 事件类型：model/tool/notice/retry/error */
    private String status;      /* 事件状态 */
    private int stepNo;         /* 步骤号 */
    private String notice;      /* notice/retry 提示文本 */
    private String error;       /* error 错误文本 */
    private String llmData;     /* 模型步骤数据（JSON） */
    private String toolData;    /* 工具调用数据（JSON） */
    private String tokenData;   /* Token 数据（JSON） */
    private long durationMs;    /* 耗时 */
    private String startedAt;   /* 事件开始（格式化字符串） */
    private String endedAt;     /* 事件结束（格式化字符串） */
    private String addTime;     /* 新增时间（格式化字符串） */
    private String updateTime;  /* 更新时间（格式化字符串） */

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

    public String getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(String startedAt) {
        this.startedAt = startedAt;
    }

    public String getEndedAt() {
        return endedAt;
    }

    public void setEndedAt(String endedAt) {
        this.endedAt = endedAt;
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
