package com.xxl.ai.api.business.chat.controller;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.model.dto.ChatFileContentDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatFileEntryDTO;
import com.xxl.ai.api.business.chat.service.ChatFileService;
import com.xxl.ai.api.business.chat.service.ChatService;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import com.xxl.sso.core.annotation.XxlSso;
import com.xxl.tool.core.StringTool;
import com.xxl.tool.response.Response;
import jakarta.annotation.Resource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;

/**
 * 公开会话文件 Controller（C端）：上传 / 文件树 / 内容 / 预览 / 下载 / 删除
 *
 * 与公开对话一致，按 Agent 访问 UUID + 访客标识隔离；所有文件操作限定在 Agent×访客工作区。
 *
 * @author xxl-ai 2026-12-06
 */
@RestController
@RequestMapping("/chat/file")
public class ChatFileController {

    @Resource
    private ChatService chatService;
    @Resource
    private ChatFileService chatFileService;

    /**
     * 上传文件到工作区 tmp 目录
     */
    @RequestMapping("/upload")
    @XxlSso(login = false)
    public Response<SessionAttachmentDTO> upload(@RequestParam("uuid") String uuid,
                                                 @RequestParam("visitorId") String visitorId,
                                                 @RequestParam("file") MultipartFile file) {
        try {
            return Response.ofSuccess(chatFileService.upload(requireAgent(uuid, visitorId), visitorId, file));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 文件树：列出目录直接子项
     */
    @RequestMapping("/list")
    @XxlSso(login = false)
    public Response<List<ChatFileEntryDTO>> list(@RequestParam("uuid") String uuid,
                                                 @RequestParam("visitorId") String visitorId,
                                                 @RequestParam(value = "path", required = false, defaultValue = "") String path) {
        try {
            return Response.ofSuccess(chatFileService.list(requireAgent(uuid, visitorId), visitorId, path));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 文件内容：只读文本预览
     */
    @RequestMapping("/content")
    @XxlSso(login = false)
    public Response<ChatFileContentDTO> content(@RequestParam("uuid") String uuid,
                                                @RequestParam("visitorId") String visitorId,
                                                @RequestParam("path") String path) {
        try {
            return Response.ofSuccess(chatFileService.content(requireAgent(uuid, visitorId), visitorId, path));
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 图片内联预览（仅图片类型）
     */
    @RequestMapping("/preview")
    @XxlSso(login = false)
    public ResponseEntity<org.springframework.core.io.Resource> preview(@RequestParam("uuid") String uuid,
                                                  @RequestParam("visitorId") String visitorId,
                                                  @RequestParam("path") String path) {
        try {
            ChatFileService.FileResource file = chatFileService.resource(requireAgent(uuid, visitorId), visitorId, path);
            if (!file.contentType().startsWith("image/")) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "仅支持图片预览");
            }
            return resourceResponse(file, true);
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        }
    }

    /**
     * 音频 / 视频流式播放：支持 HTTP Range，便于拖动进度条
     */
    @RequestMapping("/media")
    @XxlSso(login = false)
    public StreamingResponseBody media(@RequestParam("uuid") String uuid,
                                       @RequestParam("visitorId") String visitorId,
                                       @RequestParam("path") String path,
                                       @RequestHeader(value = HttpHeaders.RANGE, required = false) String range,
                                       jakarta.servlet.http.HttpServletResponse response) {
        try {
            ChatFileService.FileResource file = chatFileService.resource(requireAgent(uuid, visitorId), visitorId, path);
            if (!file.contentType().startsWith("audio/") && !file.contentType().startsWith("video/")) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "仅支持音视频播放");
            }
            long length = java.nio.file.Files.size(file.path());
            long start = 0;
            long count = length;
            boolean partial = StringTool.isNotBlank(range);
            if (partial) {
                List<HttpRange> ranges;
                try {
                    ranges = HttpRange.parseRanges(range);
                } catch (IllegalArgumentException e) {
                    throw new ResponseStatusException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
                }
                if (ranges.isEmpty()) {
                    throw new ResponseStatusException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
                }
                HttpRange httpRange = ranges.get(0);
                long end = httpRange.getRangeEnd(length);
                start = httpRange.getRangeStart(length);
                if (start >= length || end < start) {
                    throw new ResponseStatusException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
                }
                count = end - start + 1;
                response.setStatus(HttpStatus.PARTIAL_CONTENT.value());
                response.setHeader(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + length);
            }
            ContentDisposition disposition = ContentDisposition.inline()
                    .filename(file.name(), StandardCharsets.UTF_8)
                    .build();
            response.setHeader(HttpHeaders.ACCEPT_RANGES, "bytes");
            response.setHeader(HttpHeaders.CONTENT_DISPOSITION, disposition.toString());
            response.setContentType(file.contentType());
            response.setContentLengthLong(count);
            return streamRange(file.path(), start, count);
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        }
    }

    /**
     * 浏览器新页面打开：安全类型以内联方式返回，避免同源脚本执行
     */
    @RequestMapping("/view")
    @XxlSso(login = false)
    public ResponseEntity<org.springframework.core.io.Resource> view(@RequestParam("uuid") String uuid,
                                                                    @RequestParam("visitorId") String visitorId,
                                                                    @RequestParam("path") String path) {
        try {
            ChatFileService.FileResource file = chatFileService.resource(requireAgent(uuid, visitorId), visitorId, path);
            /* HTML / SVG 内联存在同源脚本风险，降级为附件下载；其余类型以纯文本 / 媒体方式打开 */
            boolean safeInline = !"image/svg+xml".equals(file.contentType());
            ContentDisposition disposition = (safeInline ? ContentDisposition.inline() : ContentDisposition.attachment())
                    .filename(file.name(), StandardCharsets.UTF_8)
                    .build();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                    .header("X-Content-Type-Options", "nosniff")
                    .contentType(MediaType.parseMediaType(safeInline ? file.contentType() : "application/octet-stream"))
                    .body(new FileSystemResource(file.path()));
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        }
    }

    /**
     * 文件下载（附件形式）
     */
    @RequestMapping("/download")
    @XxlSso(login = false)
    public ResponseEntity<org.springframework.core.io.Resource> download(@RequestParam("uuid") String uuid,
                                                   @RequestParam("visitorId") String visitorId,
                                                   @RequestParam("path") String path) {
        try {
            ChatFileService.FileResource file = chatFileService.resource(requireAgent(uuid, visitorId), visitorId, path);
            return resourceResponse(file, false);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        }
    }

    /**
     * 删除待发送附件：仅允许 tmp 目录
     */
    @RequestMapping("/delete")
    @XxlSso(login = false)
    public Response<String> delete(@RequestParam("uuid") String uuid,
                                   @RequestParam("visitorId") String visitorId,
                                   @RequestParam("path") String path) {
        try {
            chatFileService.delete(requireAgent(uuid, visitorId), visitorId, path);
            return Response.ofSuccess();
        } catch (Exception e) {
            return Response.ofFail(e.getMessage());
        }
    }

    /**
     * 解析可用 Agent：非空访客标识 + 已发布 Agent
     */
    private Agent requireAgent(String uuid, String visitorId) {
        if (StringTool.isBlank(uuid)) {
            throw new IllegalArgumentException("Agent 标识无效");
        }
        if (StringTool.isBlank(visitorId)) {
            throw new IllegalArgumentException("访客标识无效");
        }
        return chatService.requireReadyAgent(uuid);
    }

    /**
     * 按 Range 流式输出文件片段：避免整段音视频进入内存
     */
    private StreamingResponseBody streamRange(Path path, long start, long count) {
        return outputStream -> {
            try (RandomAccessFile file = new RandomAccessFile(path.toFile(), "r")) {
                file.seek(start);
                byte[] buffer = new byte[8192];
                long remaining = count;
                while (remaining > 0) {
                    int read = file.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                    if (read < 0) {
                        break;
                    }
                    outputStream.write(buffer, 0, read);
                    remaining -= read;
                }
            }
        };
    }

    /**
     * 构造文件响应：预览用 inline，下载用 attachment；文件名按 UTF-8 编码
     */
    private ResponseEntity<org.springframework.core.io.Resource> resourceResponse(ChatFileService.FileResource file, boolean inline) {
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(file.name(), StandardCharsets.UTF_8)
                .build();
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(MediaType.parseMediaType(file.contentType()));
        try {
            builder.contentLength(java.nio.file.Files.size(file.path()));
        } catch (Exception ignored) {
        }
        return builder.body(new FileSystemResource(file.path()));
    }

}
