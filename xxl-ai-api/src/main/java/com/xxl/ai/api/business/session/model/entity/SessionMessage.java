package com.xxl.ai.api.business.session.model.entity;

import java.util.Date;

/**
 * 会话消息实体（只存用户输入与助手最终输出）
 *
 * @author xxl-ai 2026-09-05
 */
public class SessionMessage {

    private long id;                /* 消息ID */
    private long sessionId;         /* 会话ID */
    private long parentMessageId;   /* 助手消息指向本轮用户消息；用户消息为0 */
    private String role;            /* 角色：user-用户、assistant-助手 */
    private String status;          /* 状态：completed/running/success/error/aborted/truncated */
    private String content;         /* 用户输入 / 助手最终输出 */
    private String attachmentsJson; /* 用户消息附件 JSON（名称 / 相对路径 / 体积 / 分类） */
    private String error;           /* 失败原因（可空） */
    private Date startedAt;         /* 轮次开始时间 */
    private Date endedAt;           /* 轮次结束时间 */
    private Date addTime;           /* 新增时间 */
    private Date updateTime;        /* 更新时间 */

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

    public long getParentMessageId() {
        return parentMessageId;
    }

    public void setParentMessageId(long parentMessageId) {
        this.parentMessageId = parentMessageId;
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public String getAttachmentsJson() {
        return attachmentsJson;
    }

    public void setAttachmentsJson(String attachmentsJson) {
        this.attachmentsJson = attachmentsJson;
    }

    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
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
