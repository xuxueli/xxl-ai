package com.xxl.ai.api.business.chat.model.dto;

/**
 * 工作区文件内容 DTO（只读文本预览）
 *
 * @author xxl-ai 2026-12-06
 */
public class ChatFileContentDTO {

    private String name;        /* 文件名 */
    private String path;        /* 工作区相对路径 */
    private long size;          /* 字节数 */
    private String content;     /* 文本内容（二进制为空） */
    private boolean truncated;  /* 是否超限截断 */
    private boolean binary;     /* 是否二进制 */

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getPath() {
        return path;
    }

    public void setPath(String path) {
        this.path = path;
    }

    public long getSize() {
        return size;
    }

    public void setSize(long size) {
        this.size = size;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public boolean isTruncated() {
        return truncated;
    }

    public void setTruncated(boolean truncated) {
        this.truncated = truncated;
    }

    public boolean isBinary() {
        return binary;
    }

    public void setBinary(boolean binary) {
        this.binary = binary;
    }

}
