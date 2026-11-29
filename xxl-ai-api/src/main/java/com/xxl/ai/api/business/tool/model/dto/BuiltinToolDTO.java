package com.xxl.ai.api.business.tool.model.dto;

/**
 * 内置工具展示DTO
 *
 * @author xxl-ai 2026-11-29
 */
public class BuiltinToolDTO {

    private String name;        /* 工具名称 */
    private String category;    /* 所属分类：fs-文件、shell-终端 */
    private boolean readOnly;   /* 是否只读 */

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public boolean isReadOnly() {
        return readOnly;
    }

    public void setReadOnly(boolean readOnly) {
        this.readOnly = readOnly;
    }

}
