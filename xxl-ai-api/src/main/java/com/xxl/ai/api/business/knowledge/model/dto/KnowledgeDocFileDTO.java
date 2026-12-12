package com.xxl.ai.api.business.knowledge.model.dto;

import java.nio.file.Path;

/**
 * 知识文档原文件下载信息（内部传输，不参与 JSON 序列化）
 *
 * @author xxl-ai 2026-12-13
 */
public class KnowledgeDocFileDTO {

    private Path path;          /* 原文件磁盘路径 */
    private String fileName;    /* 下载文件名（含扩展名） */
    private String mimeType;    /* 下载响应类型 */
    private long size;          /* 文件字节数 */

    public Path getPath() {
        return path;
    }

    public void setPath(Path path) {
        this.path = path;
    }

    public String getFileName() {
        return fileName;
    }

    public void setFileName(String fileName) {
        this.fileName = fileName;
    }

    public String getMimeType() {
        return mimeType;
    }

    public void setMimeType(String mimeType) {
        this.mimeType = mimeType;
    }

    public long getSize() {
        return size;
    }

    public void setSize(long size) {
        this.size = size;
    }

}
