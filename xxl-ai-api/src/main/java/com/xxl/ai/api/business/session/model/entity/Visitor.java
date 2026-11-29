package com.xxl.ai.api.business.session.model.entity;

import java.util.Date;

/**
 * 访客实体（记录访客标识与首次访问时间）
 *
 * @author xxl-ai 2026-11-29
 */
public class Visitor {

    private long id;            /* 访客ID */
    private String visitorId;   /* 访客标识（前端生成，全局唯一） */
    private Date addTime;       /* 首次访问时间 */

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

    public Date getAddTime() {
        return addTime;
    }

    public void setAddTime(Date addTime) {
        this.addTime = addTime;
    }

}
