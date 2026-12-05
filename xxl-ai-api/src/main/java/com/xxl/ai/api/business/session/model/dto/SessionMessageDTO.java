package com.xxl.ai.api.business.session.model.dto;

import java.util.ArrayList;
import java.util.List;

/**
 * 会话消息 展示DTO（管理端明细，内嵌执行事件）
 *
 * @author xxl-ai 2026-10-17
 */
public class SessionMessageDTO {

    private long id;                /* 消息ID */
    private long sessionId;         /* 会话ID */
    private long parentMessageId;   /* 父消息ID */
    private String role;            /* 角色：user-用户、assistant-助手 */
    private String status;          /* 消息状态 */
    private String content;         /* 消息内容 */
    private List<SessionAttachmentDTO> attachments = new ArrayList<>(); /* 用户消息附件 */
    private String error;           /* 失败原因 */
    private String startedAt;       /* 轮次开始（格式化字符串） */
    private String endedAt;         /* 轮次结束（格式化字符串） */
    private String addTime;         /* 新增时间（格式化字符串） */
    private String updateTime;      /* 更新时间（格式化字符串） */
    private List<SessionEventDTO> events = new ArrayList<>(); /* 执行事件 */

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

    public List<SessionAttachmentDTO> getAttachments() {
        return attachments;
    }

    public void setAttachments(List<SessionAttachmentDTO> attachments) {
        this.attachments = attachments;
    }

    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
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

    public List<SessionEventDTO> getEvents() {
        return events;
    }

    public void setEvents(List<SessionEventDTO> events) {
        this.events = events;
    }

}
