package com.xxl.ai.api.business.chat.model.adaptor;

import com.xxl.ai.api.business.chat.model.dto.ChatSessionDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatSessionMsgDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionMsg;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.DateTool;

import java.util.ArrayList;
import java.util.List;

/**
 * 公开会话适配器（实体 → DTO，时间字段统一格式化为字符串）
 *
 * @author xxl-ai 2026-12-06
 */
public class ChatSessionAdaptor {

    /**
     * 会话实体转 DTO
     */
    public static ChatSessionDTO adapt(Session session) {
        if (session == null) {
            return null;
        }
        ChatSessionDTO dto = new ChatSessionDTO();
        dto.setId(session.getId());
        dto.setAgentId(session.getAgentId());
        dto.setVisitorId(session.getVisitorId());
        dto.setTitle(session.getTitle());
        dto.setAddTime(DateTool.formatDateTime(session.getAddTime()));
        dto.setUpdateTime(DateTool.formatDateTime(session.getUpdateTime()));
        dto.setStatus(session.getStatus());
        return dto;
    }

    /**
     * 会话实体集合转 DTO 集合
     */
    public static List<ChatSessionDTO> adaptSessions(List<Session> sessions) {
        List<ChatSessionDTO> list = new ArrayList<>();
        if (CollectionTool.isNotEmpty(sessions)) {
            for (Session session : sessions) {
                list.add(adapt(session));
            }
        }
        return list;
    }

    /**
     * 会话消息实体转 DTO
     */
    public static ChatSessionMsgDTO adapt(SessionMsg msg) {
        if (msg == null) {
            return null;
        }
        ChatSessionMsgDTO dto = new ChatSessionMsgDTO();
        dto.setId(msg.getId());
        dto.setSessionId(msg.getSessionId());
        dto.setRole(msg.getRole());
        dto.setReasoning(msg.getReasoning());
        dto.setContent(msg.getContent());
        dto.setParts(msg.getParts());
        dto.setUsage(msg.getUsage());
        dto.setSteps(msg.getSteps());
        dto.setStatus(msg.getStatus());
        dto.setAddTime(DateTool.formatDateTime(msg.getAddTime()));
        dto.setUpdateTime(DateTool.formatDateTime(msg.getUpdateTime()));
        return dto;
    }

    /**
     * 会话消息实体集合转 DTO 集合
     */
    public static List<ChatSessionMsgDTO> adaptMsgs(List<SessionMsg> messages) {
        List<ChatSessionMsgDTO> list = new ArrayList<>();
        if (CollectionTool.isNotEmpty(messages)) {
            for (SessionMsg msg : messages) {
                list.add(adapt(msg));
            }
        }
        return list;
    }

}
