package com.xxl.ai.api.business.chat.service;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.chat.model.dto.ChatFileContentDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatFileEntryDTO;
import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Path;
import java.util.List;

/**
 * 公开会话文件 Service（Agent×访客工作区）
 *
 * 上传落到 {@code <workspace>/tmp}；发送前按工作区相对路径重新校验附件；
 * 文件树 / 内容 / 图片预览 / 下载均限定在当前 Agent×访客工作区内。
 *
 * @author xxl-ai 2026-12-06
 */
public interface ChatFileService {

    /**
     * 上传单个文件到工作区 tmp 目录：同名生成新副本，不覆盖
     */
    SessionAttachmentDTO upload(Agent agent, String visitorId, MultipartFile file);

    /**
     * 发送前校验并归一附件：重新计算公式大小与分类，路径必须位于工作区
     */
    List<SessionAttachmentDTO> normalize(Agent agent, String visitorId, List<SessionAttachmentDTO> attachments);

    /**
     * 列出目录直接子项：目录在前、名称升序
     */
    List<ChatFileEntryDTO> list(Agent agent, String visitorId, String path);

    /**
     * 读取文本内容（超限截断、二进制判定）
     */
    ChatFileContentDTO content(Agent agent, String visitorId, String path);

    /**
     * 解析可下载 / 可预览的文件资源（工作区边界与真实路径已校验）
     */
    FileResource resource(Agent agent, String visitorId, String path);

    /**
     * 删除待发送附件：只允许删除 tmp 目录下的文件
     */
    void delete(Agent agent, String visitorId, String path);

    /**
     * 文件资源：真实路径、文件名与 MIME
     */
    record FileResource(Path path, String name, String contentType) {
    }

}
