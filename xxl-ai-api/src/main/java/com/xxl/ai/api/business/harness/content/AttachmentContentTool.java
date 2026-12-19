package com.xxl.ai.api.business.harness.content;

import com.xxl.ai.api.business.chat.constant.ChatFileKindEnum;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.ai.api.framework.util.I18nUtil;
import com.xxl.tool.core.StringTool;
import org.springframework.ai.content.Media;
import org.springframework.stereotype.Component;
import org.springframework.util.MimeTypeUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * 会话附件内容装配（harness content）
 *
 * 当前轮与历史消息共用的唯一附件输入构建入口：
 *  - 多模态模型：工作区内真实图片且不超过 10MB 时内联为图片内容块，不再附路径块；
 *  - 非图片、非多模态、超限、越界或读取失败：统一回退为工作区相对路径块，由模型借助工具读取。
 *
 * @author xxl-ai 2026-12-19
 */
@Component
public class AttachmentContentTool {

    /** 单张图片内联上限（10MB，与 Desk 对齐） */
    private static final long MAX_INLINE_IMAGE_BYTES = 10 * 1024 * 1024L;

    /**
     * 构建附件模型输入：原始正文 + 路径块文本 + 可直传图片内容块
     */
    public AttachmentPrompt build(String content,
                                  List<SessionAttachmentDTO> attachments,
                                  Path workspace,
                                  boolean multimodal) {
        List<Media> images = new ArrayList<>();
        List<String> pathAttachments = new ArrayList<>();
        if (attachments != null) {
            for (SessionAttachmentDTO attachment : attachments) {
                if (attachment == null || StringTool.isBlank(attachment.getPath())) {
                    continue;
                }
                Media image = multimodal ? readImageAttachment(attachment, workspace) : null;
                if (image != null) {
                    images.add(image);
                } else {
                    pathAttachments.add(attachment.getPath().replace('\\', '/'));
                }
            }
        }

        String text = content == null ? "" : content;
        if (!pathAttachments.isEmpty()) {
            StringBuilder builder = new StringBuilder(text);
            if (!text.isEmpty()) {
                builder.append("\n\n");
            }
            builder.append(I18nUtil.getString("harness_file_attachments_title")).append("\n");
            for (String path : pathAttachments) {
                builder.append("- ").append(path).append("\n");
            }
            builder.append(I18nUtil.getString("harness_file_attachments_hint"));
            text = builder.toString();
        }
        return new AttachmentPrompt(text, images);
    }

    /**
     * 读取单张图片附件：工作区内真实文件、图片扩展名、不超过上限时返回 Media，否则返回 null 回退路径块
     */
    private Media readImageAttachment(SessionAttachmentDTO attachment, Path workspace) {
        String mimeType = ChatFileKindEnum.imageMimeOf(attachment.getPath());
        if (mimeType == null || workspace == null) {
            return null;
        }
        try {
            Path root = workspace.toAbsolutePath().normalize();
            Path target = root.resolve(attachment.getPath().replace('\\', '/')).normalize();
            if (!target.startsWith(root) || !Files.isRegularFile(target)) {
                return null;
            }
            Path real = target.toRealPath();
            if (!real.startsWith(root.toRealPath()) || Files.size(real) > MAX_INLINE_IMAGE_BYTES) {
                return null;
            }
            byte[] data = Files.readAllBytes(real);
            return Media.builder()
                    .mimeType(MimeTypeUtils.parseMimeType(mimeType))
                    .data(data)
                    .build();
        } catch (Exception e) {
            // 文件已删除、越界、软链逃逸或不可读：回退为工作区路径块
            return null;
        }
    }

    /**
     * 附件输入构建结果：给模型的文本（含路径块）与图片内容块
     */
    public record AttachmentPrompt(String text, List<Media> images) {
    }

}
