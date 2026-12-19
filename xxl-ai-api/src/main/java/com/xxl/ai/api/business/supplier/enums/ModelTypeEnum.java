package com.xxl.ai.api.business.supplier.enums;

import com.xxl.tool.core.EnumTool;

/**
 * 供应商模型类型枚举
 *
 * 编码：0-会话、1-嵌入、2-文生图；声明顺序即前端下拉顺序。
 *
 * @author xxl-ai 2026-09-05
 */
public enum ModelTypeEnum implements EnumTool.IEnum {

    CHAT(0, "会话模型"),
    EMBEDDING(1, "嵌入模型"),
    TEXT_TO_IMAGE(2, "文生图模型");

    private int code;       /* 类型编码 */
    private String title;   /* 类型描述 */

    ModelTypeEnum(int code, String title) {
        this.code = code;
        this.title = title;
    }

    public int getCode() {
        return code;
    }

    public String getTitle() {
        return title;
    }

    /**
     * 是否可用于会话（仅会话模型）
     */
    public static boolean isChat(int code) {
        return code == CHAT.code;
    }

    /**
     * 是否为嵌入模型
     */
    public static boolean isEmbedding(int code) {
        return code == EMBEDDING.code;
    }

}
