package com.xxl.ai.api.business.knowledge.model.entity;

import java.util.Date;

/**
 * 知识文档 实体
 *
 * @author xxl-ai 2026-09-05
 */
public class KnowledgeDoc {

    private long id;         /* 文档ID */
    private long spaceId;    /* 空间ID */
    private long baseId;     /* 知识库ID */
    private String name;     /* 文档名称 */
    private String content;  /* 文档内容 */
    private String fileType; /* 原文件类型：doc/docx/ppt/pptx/pdf/txt/md，粘贴文本文档为空 */
    private int chunkCount;  /* 分片数量 */
    private int status;      /* 状态：0-未处理、1-已向量化、2-失败 */
    private Date addTime;    /* 新增时间 */
    private Date updateTime; /* 更新时间 */

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public long getSpaceId() {
        return spaceId;
    }

    public void setSpaceId(long spaceId) {
        this.spaceId = spaceId;
    }

    public long getBaseId() {
        return baseId;
    }

    public void setBaseId(long baseId) {
        this.baseId = baseId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public String getFileType() {
        return fileType;
    }

    public void setFileType(String fileType) {
        this.fileType = fileType;
    }

    public int getChunkCount() {
        return chunkCount;
    }

    public void setChunkCount(int chunkCount) {
        this.chunkCount = chunkCount;
    }

    public int getStatus() {
        return status;
    }

    public void setStatus(int status) {
        this.status = status;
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