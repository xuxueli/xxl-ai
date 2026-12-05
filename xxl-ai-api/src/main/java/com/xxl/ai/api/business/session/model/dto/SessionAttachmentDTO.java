package com.xxl.ai.api.business.session.model.dto;

/**
 * 会话附件 DTO（用户上传文件：名称 / 工作区相对路径 / 体积 / 分类）
 *
 * path 为相对 Agent×访客工作区的路径（如 tmp/报表.xlsx），不存服务器绝对路径。
 *
 * @author xxl-ai 2026-12-06
 */
public class SessionAttachmentDTO {

    private String name;        /* 文件名（含扩展名） */
    private String path;        /* 工作区相对路径 */
    private long size;          /* 字节数 */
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
