package com.xxl.ai.api.business.chat.service.impl;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.constant.ChatFileKindEnum;
import com.xxl.ai.api.business.chat.model.dto.ChatFileContentDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatFileEntryDTO;
import com.xxl.ai.api.business.chat.service.ChatFileService;
import com.xxl.ai.api.business.harness.runtime.RuntimePathTool;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/**
 * 公开会话文件 Service 实现（只读写 Agent×访客工作区）
 *
 * @author xxl-ai 2026-12-06
 */
@Service
public class ChatFileServiceImpl implements ChatFileService {

    private static final Logger logger = LoggerFactory.getLogger(ChatFileServiceImpl.class);

    /** 单文件上传上限：与 spring.servlet.multipart.max-file-size 保持一致 */
    private static final long MAX_UPLOAD_BYTES = 20 * 1024 * 1024L;
    /** 单轮消息附件数量上限 */
    private static final int MAX_ATTACHMENTS = 10;
    /** 文本预览读取上限 */
    private static final long MAX_TEXT_BYTES = 10 * 1024 * 1024L;
    /** 单目录返回上限，避免一次拉取过多文件 */
    private static final int MAX_LIST_SIZE = 500;
    /** 上传目录名 */
    private static final String TMP_DIR = "tmp";

    @Resource
    private RuntimePathTool runtimePathTool;

    @Override
    public SessionAttachmentDTO upload(Agent agent, String visitorId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("上传文件为空");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw new IllegalArgumentException("单个文件不能超过 20MB");
        }
        String name = sanitizeName(file.getOriginalFilename());
        if (!ChatFileKindEnum.of(name).uploadable()) {
            throw new IllegalArgumentException("不支持该文件类型");
        }

        Path workspace = workspaceOf(agent, visitorId);
        Path tmpDir = workspace.resolve(TMP_DIR);
        try {
            Files.createDirectories(tmpDir);
            Path target = uniqueTarget(tmpDir, name);
            try (InputStream inputStream = file.getInputStream()) {
                Files.copy(inputStream, target, StandardCopyOption.REPLACE_EXISTING);
            }
            return attachmentOf(workspace, target);
        } catch (IOException e) {
            logger.warn("会话文件上传失败, agentId={}, name={}, err={}", agent.getId(), name, e.getMessage());
            throw new IllegalStateException("文件上传失败");
        }
    }

    @Override
    public List<SessionAttachmentDTO> normalize(Agent agent, String visitorId, List<SessionAttachmentDTO> attachments) {
        if (CollectionTool.isEmpty(attachments)) {
            return new ArrayList<>();
        }
        if (attachments.size() > MAX_ATTACHMENTS) {
            throw new IllegalArgumentException("单条消息最多附加 " + MAX_ATTACHMENTS + " 个文件");
        }
        Path workspace = workspaceOf(agent, visitorId);
        List<SessionAttachmentDTO> normalized = new ArrayList<>();
        for (SessionAttachmentDTO attachment : attachments) {
            if (attachment == null || StringTool.isBlank(attachment.getPath())) {
                throw new IllegalArgumentException("附件路径无效");
            }
            Path target = resolveExisting(workspace, attachment.getPath());
            if (!Files.isRegularFile(target)) {
                throw new IllegalArgumentException("附件不存在或不是文件");
            }
            normalized.add(attachmentOf(workspace, target));
        }
        return normalized;
    }

    @Override
    public List<ChatFileEntryDTO> list(Agent agent, String visitorId, String path) {
        Path workspace = workspaceOf(agent, visitorId);
        Path dir = resolveExisting(workspace, path);
        if (!Files.isDirectory(dir)) {
            throw new IllegalArgumentException("目标不是目录");
        }
        List<Path> children;
        try (Stream<Path> stream = Files.list(dir)) {
            children = stream.limit(MAX_LIST_SIZE + 1L).toList();
        } catch (IOException e) {
            throw new IllegalStateException("目录读取失败");
        }
        if (children.size() > MAX_LIST_SIZE) {
            throw new IllegalArgumentException("目录文件过多，请缩小查看范围");
        }
        List<ChatFileEntryDTO> entries = new ArrayList<>();
        for (Path child : children) {
            // 软链接可能指向工作区外，树中直接忽略
            if (Files.isSymbolicLink(child)) {
                continue;
            }
            ChatFileEntryDTO entry = new ChatFileEntryDTO();
            String name = child.getFileName().toString();
            boolean directory = Files.isDirectory(child);
            entry.setName(name);
            entry.setPath(relativeOf(workspace, child));
            entry.setIsDir(directory);
            entry.setKind(ChatFileKindEnum.of(name).getCode());
            try {
                entry.setSize(directory ? 0 : Files.size(child));
            } catch (IOException ignored) {
            }
            entries.add(entry);
        }
        entries.sort(Comparator.comparing(ChatFileEntryDTO::getIsDir).reversed()
                .thenComparing(ChatFileEntryDTO::getName, String.CASE_INSENSITIVE_ORDER));
        return entries;
    }

    @Override
    public ChatFileContentDTO content(Agent agent, String visitorId, String path) {
        Path workspace = workspaceOf(agent, visitorId);
        Path target = resolveExisting(workspace, path);
        if (!Files.isRegularFile(target)) {
            throw new IllegalArgumentException("目标不是文件");
        }
        try {
            long size = Files.size(target);
            long readSize = Math.min(size, MAX_TEXT_BYTES);
            byte[] bytes = new byte[(int) readSize];
            try (InputStream inputStream = Files.newInputStream(target)) {
                int offset = 0;
                while (offset < bytes.length) {
                    int read = inputStream.read(bytes, offset, bytes.length - offset);
                    if (read < 0) {
                        break;
                    }
                    offset += read;
                }
            }
            boolean binary = containsNull(bytes);
            ChatFileContentDTO dto = new ChatFileContentDTO();
            dto.setName(target.getFileName().toString());
            dto.setPath(relativeOf(workspace, target));
            dto.setSize(size);
            dto.setTruncated(size > MAX_TEXT_BYTES);
            dto.setBinary(binary);
            dto.setContent(binary ? "" : new String(bytes, StandardCharsets.UTF_8));
            return dto;
        } catch (IOException e) {
            throw new IllegalStateException("文件读取失败");
        }
    }

    @Override
    public FileResource resource(Agent agent, String visitorId, String path) {
        Path workspace = workspaceOf(agent, visitorId);
        Path target = resolveExisting(workspace, path);
        if (!Files.isRegularFile(target)) {
            throw new IllegalArgumentException("目标不是文件");
        }
        String name = target.getFileName().toString();
        return new FileResource(target, name, ChatFileKindEnum.mimeOf(name));
    }

    @Override
    public void delete(Agent agent, String visitorId, String path) {
        if (StringTool.isBlank(path)) {
            return;
        }
        Path workspace = workspaceOf(agent, visitorId);
        Path target = workspace.resolve(path.replace('\\', '/')).normalize();
        Path tmpDir = workspace.resolve(TMP_DIR).normalize();
        if (!target.startsWith(tmpDir) || target.equals(tmpDir)) {
            throw new IllegalArgumentException("仅可删除上传目录内的文件");
        }
        try {
            Files.deleteIfExists(target);
        } catch (IOException e) {
            throw new IllegalStateException("文件删除失败");
        }
    }

    /**
     * 工作区目录：不存在时创建
     */
    private Path workspaceOf(Agent agent, String visitorId) {
        Path workspace = runtimePathTool.workspace(agent.getSpaceId(), agent.getId(), visitorId);
        try {
            Files.createDirectories(workspace);
            return workspace.toRealPath();
        } catch (IOException e) {
            throw new IllegalStateException("工作区不可用");
        }
    }

    /**
     * 解析工作区内已存在的路径：拒绝相对越界与软链接逃逸
     */
    private Path resolveExisting(Path workspace, String path) {
        Path target = StringTool.isBlank(path)
                ? workspace
                : workspace.resolve(path.replace('\\', '/')).normalize();
        if (!target.startsWith(workspace)) {
            throw new IllegalArgumentException("仅可访问工作区内的文件");
        }
        try {
            if (!Files.exists(target)) {
                throw new IllegalArgumentException("文件不存在");
            }
            Path real = target.toRealPath();
            if (!real.startsWith(workspace)) {
                throw new IllegalArgumentException("仅可访问工作区内的文件");
            }
            return real;
        } catch (IOException e) {
            throw new IllegalArgumentException("文件不存在");
        }
    }

    /**
     * 工作区相对路径（统一使用正斜杠，供前端与模型上下文使用）
     */
    private String relativeOf(Path workspace, Path target) {
        return workspace.relativize(target).toString().replace('\\', '/');
    }

    /**
     * 文件元数据：名称 / 相对路径 / 体积 / 分类
     */
    private SessionAttachmentDTO attachmentOf(Path workspace, Path target) {
        try {
            SessionAttachmentDTO attachment = new SessionAttachmentDTO();
            attachment.setName(target.getFileName().toString());
            attachment.setPath(relativeOf(workspace, target));
            attachment.setSize(Files.size(target));
            attachment.setKind(ChatFileKindEnum.of(target.getFileName().toString()).getCode());
            return attachment;
        } catch (IOException e) {
            throw new IllegalStateException("文件读取失败");
        }
    }

    /**
     * 生成不冲突的目标路径：同名文件追加 (1) / (2) …
     */
    private Path uniqueTarget(Path dir, String name) {
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        Path target = dir.resolve(name);
        int index = 1;
        while (Files.exists(target)) {
            target = dir.resolve(base + " (" + index + ")" + extension);
            index++;
        }
        return target;
    }

    /**
     * 文件名净化：只保留文件名部分，去掉控制字符并限制长度
     */
    private String sanitizeName(String originalName) {
        String name = originalName == null ? "" : originalName.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).trim();
        name = name.replaceAll("[\\r\\n\\t]", "");
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
            name = "file";
        }
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        if (base.length() > 80) {
            base = base.substring(0, 80);
        }
        if (extension.length() > 20) {
            extension = extension.substring(0, 20);
        }
        return base + extension;
    }

    /**
     * 是否含 NUL 字节：判定为二进制
     */
    private boolean containsNull(byte[] bytes) {
        for (byte value : bytes) {
            if (value == 0) {
                return true;
            }
        }
        return false;
    }

}
