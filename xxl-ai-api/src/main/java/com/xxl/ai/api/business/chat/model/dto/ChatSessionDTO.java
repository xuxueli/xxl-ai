package com.xxl.ai.api.business.chat.model.dto;

/**
 * 公开会话 展示DTO（时间字段为格式化字符串，避免直接暴露实体 Date）
 *
 * @author xxl-ai 2026-12-06
 */
public class ChatSessionDTO {

    private long id;                /* 会话ID */
    private long agentId;           /* AgentID */
    private String visitorId;       /* 访客标识 */
    private String title;           /* 会话标题 */
    private String addTime;         /* 新增时间（格式化字符串） */
    private String updateTime;      /* 更新时间（格式化字符串） */
    private String status;          /* 会话状态：idle-空闲 / running-生成中（列表派生，不落库） */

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

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

}
