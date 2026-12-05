package com.xxl.ai.api.business.supplier.enums;

import com.xxl.tool.core.EnumTool;

/**
 * 供应商模型类型枚举
 *
 * 编码保持历史兼容：0-对话、1-嵌入；新增通用模型与文生图模型使用追加编码。
 * 声明顺序即前端下拉顺序，与 Desk 保持一致。
 *
 * @author xxl-ai 2026-09-05
 */
public enum ModelTypeEnum implements EnumTool.IEnum {

    GENERAL(2, "通用模型"),
    CHAT(0, "对话模型"),
    EMBEDDING(1, "嵌入模型"),
    TEXT_TO_IMAGE(3, "文生图模型");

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
     * 是否可用于对话（对话 / 通用模型）
     */
    public static boolean isChat(int code) {
        return code == CHAT.code || code == GENERAL.code;
    }

    /**
     * 是否为嵌入模型
     */
    public static boolean isEmbedding(int code) {
        return code == EMBEDDING.code;
    }

}
