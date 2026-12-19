package com.xxl.ai.api.business.supplier.model.dto;

import java.util.List;

/**
 * 供应商模型 展示DTO
 *
 * @author xxl-ai 2026-09-05
 */
public class SupplierModelDTO {

    private long id;            /* 模型ID */
    private long supplierId;    /* 供应商ID */
    private String model;       /* 模型标识 */
    private int type;           /* 类型：0-会话、1-嵌入、2-文生图 */
    private List<String> tags;  /* 模型标签（如 multimodal） */
    private Integer contextWindow; /* 上下文窗口（Token），空值保存时回退默认值 */

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public long getSupplierId() {
        return supplierId;
    }

    public void setSupplierId(long supplierId) {
        this.supplierId = supplierId;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public int getType() {
        return type;
    }

    public void setType(int type) {
        this.type = type;
    }

    public List<String> getTags() {
        return tags;
    }

    public void setTags(List<String> tags) {
        this.tags = tags;
    }

    public Integer getContextWindow() {
        return contextWindow;
    }

    public void setContextWindow(Integer contextWindow) {
        this.contextWindow = contextWindow;
    }

}
