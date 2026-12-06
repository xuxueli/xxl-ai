package com.xxl.ai.api.business.chat.model.adaptor;

import com.xxl.ai.api.business.chat.model.dto.ChatSessionDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatSessionEventDTO;
import com.xxl.ai.api.business.chat.model.dto.ChatSessionMessageDTO;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.adaptor.SessionAttachmentAdaptor;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.business.session.model.vo.SessionContext;
import com.xxl.ai.api.business.session.model.vo.SessionConversation;
import com.xxl.ai.api.business.session.model.vo.SessionMetrics;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.DateTool;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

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
        dto.setStatus(session.getStatus());
        dto.setMetrics(SessionMetrics.parse(session.getMetricsJson()));
        dto.setContext(SessionContext.parse(session.getContextJson()));
        dto.setAddTime(format(session.getAddTime()));
        dto.setUpdateTime(format(session.getUpdateTime()));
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
     * 会话消息与事件转消息 DTO 列表（事件按消息分组内嵌）
     */
    public static List<ChatSessionMessageDTO> adaptConversation(SessionConversation conversation) {
        if (conversation == null || CollectionTool.isEmpty(conversation.messages())) {
            return new ArrayList<>();
        }
        Map<Long, List<ChatSessionEventDTO>> grouped = new HashMap<>();
        if (CollectionTool.isNotEmpty(conversation.events())) {
            for (SessionEvent event : conversation.events()) {
                grouped.computeIfAbsent(event.getMessageId(), key -> new ArrayList<>()).add(adapt(event));
            }
        }
        List<ChatSessionMessageDTO> list = new ArrayList<>();
        for (SessionMessage message : conversation.messages()) {
            ChatSessionMessageDTO dto = adapt(message);
            dto.setEvents(grouped.getOrDefault(message.getId(), new ArrayList<>()));
            list.add(dto);
        }
        return list;
    }

    /**
     * 消息实体转 DTO（不含事件）
     */
    public static ChatSessionMessageDTO adapt(SessionMessage message) {
        if (message == null) {
            return null;
        }
        ChatSessionMessageDTO dto = new ChatSessionMessageDTO();
        dto.setId(message.getId());
        dto.setSessionId(message.getSessionId());
        dto.setParentMessageId(message.getParentMessageId());
        dto.setRole(message.getRole());
        dto.setStatus(message.getStatus());
        dto.setContent(message.getContent());
        dto.setAttachments(SessionAttachmentAdaptor.parse(message.getAttachmentsJson()));
        dto.setError(message.getError());
        dto.setStartedAt(format(message.getStartedAt()));
        dto.setEndedAt(format(message.getEndedAt()));
        dto.setAddTime(format(message.getAddTime()));
        dto.setUpdateTime(format(message.getUpdateTime()));
        return dto;
    }

    /**
     * 事件实体转 DTO
     */
    public static ChatSessionEventDTO adapt(SessionEvent event) {
        if (event == null) {
            return null;
        }
        ChatSessionEventDTO dto = new ChatSessionEventDTO();
        dto.setId(event.getId());
        dto.setSessionId(event.getSessionId());
        dto.setMessageId(event.getMessageId());
        dto.setEventType(event.getEventType());
        dto.setStatus(event.getStatus());
        dto.setStepNo(event.getStepNo());
        dto.setNotice(event.getNotice());
        dto.setError(event.getError());
        dto.setLlmData(event.getLlmData());
        dto.setToolData(event.getToolData());
        dto.setTokenData(event.getTokenData());
        dto.setDurationMs(event.getDurationMs());
        dto.setStartedAt(format(event.getStartedAt()));
        dto.setEndedAt(format(event.getEndedAt()));
        dto.setAddTime(format(event.getAddTime()));
        dto.setUpdateTime(format(event.getUpdateTime()));
        return dto;
    }


    /**
     * 时间格式化：空值返回 null（生成中消息的 endedAt 为空）
     */
    private static String format(java.util.Date date) {
        return date == null ? null : DateTool.formatDateTime(date);
    }
}
