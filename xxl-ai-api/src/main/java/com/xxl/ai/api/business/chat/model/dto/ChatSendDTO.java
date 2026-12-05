package com.xxl.ai.api.business.chat.model.dto;

import com.xxl.ai.api.business.session.model.dto.SessionAttachmentDTO;

import java.util.List;

/**
 * 对话发送 请求DTO（公开对话 SSE 流式入参）
 *
 * @author xxl-ai 2026-10-02
 */
public class ChatSendDTO {

    private String uuid;        /* Agent 访问 UUID */
    private String visitorId;   /* 访客标识 */
    private long sessionId;     /* 对话ID */
    private String content;     /* 用户消息内容 */
    private List<SessionAttachmentDTO> attachments; /* 用户上传附件（服务端按 path 重新校验） */

    public String getUuid() {
        return uuid;
    }

    public void setUuid(String uuid) {
        this.uuid = uuid;
    }

    public String getVisitorId() {
        return visitorId;
    }

    public void setVisitorId(String visitorId) {
        this.visitorId = visitorId;
    }

    public long getSessionId() {
        return sessionId;
    }

    public void setSessionId(long sessionId) {
        this.sessionId = sessionId;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public List<SessionAttachmentDTO> getAttachments() {
        return attachments;
    }

    public void setAttachments(List<SessionAttachmentDTO> attachments) {
        this.attachments = attachments;
    }

}
