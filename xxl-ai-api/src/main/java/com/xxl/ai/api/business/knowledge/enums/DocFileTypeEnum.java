package com.xxl.ai.api.business.knowledge.enums;

import java.util.Locale;

/**
 * 知识文档原文件类型枚举
 *
 * 统一维护原文件后缀与 MIME 类型，文件写入、下载查询一律使用枚举后缀，避免大小写不一致。
 *
 * @author xxl-ai 2026-12-13
 */
public enum DocFileTypeEnum {

    DOC("doc", "application/msword"),
    DOCX("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    PPT("ppt", "application/vnd.ms-powerpoint"),
    PPTX("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
    PDF("pdf", "application/pdf"),
    TXT("txt", "text/plain;charset=UTF-8"),
    MD("md", "text/markdown;charset=UTF-8");

    private final String suffix;   /* 原文件后缀（小写，不含点） */
    private final String mimeType; /* 下载响应类型 */

    DocFileTypeEnum(String suffix, String mimeType) {
        this.suffix = suffix;
        this.mimeType = mimeType;
    }

    public String getSuffix() {
        return suffix;
    }

    public String getMimeType() {
        return mimeType;
    }

    /**
     * 按文件名解析类型：取最后一个点后的后缀并转小写，未匹配返回 null
     */
    public static DocFileTypeEnum ofFileName(String fileName) {
        if (fileName == null) {
            return null;
        }
        int dot = fileName.lastIndexOf('.');
        return dot >= 0 ? ofSuffix(fileName.substring(dot + 1)) : null;
    }

    /**
     * 按后缀解析类型（大小写不敏感），未匹配返回 null
     */
    public static DocFileTypeEnum ofSuffix(String suffix) {
        if (suffix == null) {
            return null;
        }
        String normalized = suffix.toLowerCase(Locale.ROOT);
        for (DocFileTypeEnum item : values()) {
            if (item.suffix.equals(normalized)) {
                return item;
            }
        }
        return null;
    }

}
