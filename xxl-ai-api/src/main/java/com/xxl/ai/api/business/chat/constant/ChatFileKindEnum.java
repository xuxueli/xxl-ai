package com.xxl.ai.api.business.chat.constant;

import java.util.List;
import java.util.Locale;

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
     * 按扩展名取 MIME：下载兜底 application/octet-stream，图片预览使用精确类型
     */
    public static String mimeOf(String name) {
        String extension = extensionOf(name);
        return switch (extension) {
            case ".png" -> "image/png";
            case ".apng" -> "image/apng";
            case ".jpg", ".jpeg" -> "image/jpeg";
            case ".gif" -> "image/gif";
            case ".webp" -> "image/webp";
            case ".avif" -> "image/avif";
            case ".bmp" -> "image/bmp";
            case ".ico" -> "image/x-icon";
            case ".svg" -> "image/svg+xml";
            case ".mp3" -> "audio/mpeg";
            case ".wav" -> "audio/wav";
            case ".ogg", ".oga", ".opus" -> "audio/ogg";
            case ".weba" -> "audio/webm";
            case ".m4a", ".m4b" -> "audio/mp4";
            case ".aac" -> "audio/aac";
            case ".flac" -> "audio/flac";
            case ".mp4", ".m4v" -> "video/mp4";
            case ".webm" -> "video/webm";
            case ".ogv" -> "video/ogg";
            case ".mov" -> "video/quicktime";
            case ".mkv" -> "video/x-matroska";
            case ".md", ".markdown" -> "text/markdown; charset=UTF-8";
            case ".pdf" -> "application/pdf";
            case ".doc" -> "application/msword";
            case ".docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case ".xls" -> "application/vnd.ms-excel";
            case ".xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            case ".ppt" -> "application/vnd.ms-powerpoint";
            case ".pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation";
            default -> of(name) == TEXT ? "text/plain; charset=UTF-8" : "application/octet-stream";
        };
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
