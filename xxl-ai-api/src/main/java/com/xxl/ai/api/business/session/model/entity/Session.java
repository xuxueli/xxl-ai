package com.xxl.ai.api.business.session.model.entity;

import java.util.Date;

/**
 * 对话 实体（公开访问，按 访客标识 隔离）
 *
 * @author xxl-ai 2026-09-05
 */
public class Session {

    private long id;            /* 对话ID */
    private long agentId;       /* AgentID */
    private String visitorId;   /* 访客标识 */
    private String title;       /* 对话标题 */
    private Date addTime;       /* 新增时间 */
    private Date updateTime;    /* 更新时间 */
    private String status;      /* 会话状态：idle-空闲 / running-生成中（列表派生，不落库） */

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

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

}
