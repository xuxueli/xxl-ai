package com.xxl.ai.api.business.supplier.enums;

import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * 供应商模型标签枚举（对齐 Desk MODEL_TAGS / MODEL_TAG_TYPES）
 *
 * 标签编码为字符串，声明顺序即归一顺序。
 *
 * @author xxl-ai 2026-12-20
 */
public enum ModelTagEnum {

    /** 推理：仅会话模型适用 */
    REASONING("reasoning", "推理", Set.of(ModelTypeEnum.CHAT)),
    /** 多模态：全类型适用（图片可直接传入模型） */
    MULTIMODAL("multimodal", "多模态",
            Set.of(ModelTypeEnum.CHAT, ModelTypeEnum.EMBEDDING, ModelTypeEnum.TEXT_TO_IMAGE));

    private final String code;               /* 标签编码 */
    private final String title;              /* 标签展示名 */
    private final Set<ModelTypeEnum> types;  /* 适用模型类型 */

    ModelTagEnum(String code, String title, Set<ModelTypeEnum> types) {
        this.code = code;
        this.title = title;
        this.types = types;
    }

    public String getCode() {
        return code;
    }

    public String getTitle() {
        return title;
    }

    /**
     * 标签是否适用于指定模型类型
     */
    public boolean isApplicable(int modelType) {
        for (ModelTypeEnum type : types) {
            if (type.getCode() == modelType) {
                return true;
            }
        }
        return false;
    }

    /**
     * 归一标签集合：仅保留合法且适用于当前模型类型的标签，去重并按固定顺序输出
     */
    public static List<String> normalize(List<String> tags, int modelType) {
        List<String> normalized = new ArrayList<>();
        if (CollectionTool.isEmpty(tags)) {
            return normalized;
        }
        List<String> cleaned = new ArrayList<>();
        for (String tag : tags) {
            if (StringTool.isNotBlank(tag)) {
                cleaned.add(tag.trim());
            }
        }
        for (ModelTagEnum item : values()) {
            if (cleaned.contains(item.code) && item.isApplicable(modelType)) {
                normalized.add(item.code);
            }
        }
        return normalized;
    }

    /**
     * 解析逗号分隔标签：空值返回空集合
     */
    public static List<String> parse(String tags, int modelType) {
        if (StringTool.isBlank(tags)) {
            return new ArrayList<>();
        }
        return normalize(List.of(tags.split(",")), modelType);
    }

    /**
     * 格式化标签：归一后逗号拼接，空集合返回 null
     */
    public static String format(List<String> tags, int modelType) {
        List<String> normalized = normalize(tags, modelType);
        return normalized.isEmpty() ? null : String.join(",", normalized);
    }

    /**
     * 格式化逗号分隔标签：归一后逗号拼接，空集合返回 null
     */
    public static String format(String tags, int modelType) {
        if (StringTool.isBlank(tags)) {
            return null;
        }
        return format(List.of(tags.split(",")), modelType);
    }

    /**
     * 是否多模态模型
     */
    public static boolean isMultimodal(String tags) {
        if (StringTool.isBlank(tags)) {
            return false;
        }
        for (String tag : tags.split(",")) {
            if (MULTIMODAL.code.equals(tag.trim())) {
                return true;
            }
        }
        return false;
    }
}
