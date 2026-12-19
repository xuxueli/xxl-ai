package com.xxl.ai.api.business.chat.constant;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 会话文件分类（扩展名、上传白名单与 MIME 单一来源）
 *
 * 仅图片、文本 / Markdown、PDF 与常见办公文档允许上传；视频 / 音频不进入会话附件范围。
 *
 * @author xxl-ai 2026-12-06
 */
public enum ChatFileKindEnum {

    IMAGE("image", List.of(".png", ".apng", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".bmp", ".ico", ".svg")),
    AUDIO("audio", List.of(".mp3", ".wav", ".ogg", ".oga", ".opus", ".weba", ".m4a", ".m4b", ".aac", ".flac")),
    VIDEO("video", List.of(".mp4", ".m4v", ".webm", ".ogv", ".mov", ".mkv")),
    TEXT("text", List.of(".txt", ".log", ".csv", ".json", ".xml", ".yaml", ".yml", ".html", ".htm", ".css",
            ".scss", ".less", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".vue", ".py", ".java", ".go",
            ".rs", ".sql", ".sh", ".bat", ".ps1", ".ini", ".toml", ".conf", ".properties")),
    MARKDOWN("markdown", List.of(".md", ".markdown")),
    PDF("pdf", List.of(".pdf")),
    WORD("word", List.of(".doc", ".docx", ".rtf", ".odt")),
    EXCEL("excel", List.of(".xls", ".xlsx", ".ods")),
    PPT("ppt", List.of(".ppt", ".pptx", ".odp")),
    OTHER("other", List.of());

    /** 图片扩展名 → MIME（与 Desk 对齐） */
    private static final Map<String, String> IMAGE_MIME_TYPES = Map.of(
            ".png", "image/png",
            ".apng", "image/apng",
            ".jpg", "image/jpeg",
            ".jpeg", "image/jpeg",
            ".gif", "image/gif",
            ".webp", "image/webp",
            ".avif", "image/avif",
            ".bmp", "image/bmp",
            ".ico", "image/x-icon",
            ".svg", "image/svg+xml"
    );

    private final String code;
    private final List<String> extensions;

    ChatFileKindEnum(String code, List<String> extensions) {
        this.code = code;
        this.extensions = extensions;
    }

    public String getCode() {
        return code;
    }

    public List<String> getExtensions() {
        return extensions;
    }

    /**
     * 按文件名解析分类：未知类型归入 other
     */
    public static ChatFileKindEnum of(String name) {
        String extension = extensionOf(name);
        for (ChatFileKindEnum kind : values()) {
            if (kind.extensions.contains(extension)) {
                return kind;
            }
        }
        return OTHER;
    }

    /**
     * 是否允许作为会话上传附件
     */
    public boolean uploadable() {
        return this != OTHER;
    }

    /**
     * 图片 MIME（非图片返回 null）
     */
    public static String imageMimeOf(String name) {
        return IMAGE_MIME_TYPES.get(extensionOf(name));
    }

    /**
     * 取小写扩展名（含点）
     */
    public static String extensionOf(String name) {
        if (name == null) {
            return "";
        }
        int dot = name.lastIndexOf('.');
        return dot >= 0 ? name.substring(dot).toLowerCase(Locale.ROOT) : "";
    }

}
