package com.xxl.ai.api.business.chat.model.dto;

/**
 * 工作区文件树节点 DTO（目录 / 文件）
 *
 * @author xxl-ai 2026-12-06
 */
public class ChatFileEntryDTO {

    private String name;        /* 名称 */
    private String path;        /* 工作区相对路径 */
    private boolean isDir;      /* 是否目录 */
    private long size;          /* 字节数（目录为0） */
    private String kind;        /* 分类：image/text/markdown/pdf/word/excel/ppt/other */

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

    public boolean getIsDir() {
        return isDir;
    }

    public void setIsDir(boolean isDir) {
        this.isDir = isDir;
    }

    public long getSize() {
        return size;
    }

    public void setSize(long size) {
        this.size = size;
    }

    public String getKind() {
        return kind;
    }

    public void setKind(String kind) {
        this.kind = kind;
    }

}
