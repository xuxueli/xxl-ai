package com.xxl.ai.api.business.session.model.adaptor;

import com.xxl.ai.api.business.session.model.dto.SessionEventDTO;
import com.xxl.ai.api.business.session.model.dto.SessionMessageDTO;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.tool.core.CollectionTool;
import com.xxl.tool.core.DateTool;

import java.util.ArrayList;
import java.util.List;

/**
 * 会话消息 / 事件适配器（实体 → DTO，时间字段统一格式化）
 *
 * @author xxl-ai 2026-12-06
 */
public class SessionAdaptor {

    /**
     * 消息实体转 DTO
     */
    public static SessionMessageDTO adapt(SessionMessage message) {
        if (message == null) {
            return null;
        }
        SessionMessageDTO dto = new SessionMessageDTO();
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
    public static SessionEventDTO adapt(SessionEvent event) {
        if (event == null) {
            return null;
        }
        SessionEventDTO dto = new SessionEventDTO();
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
     * 消息集合转 DTO 集合
     */
    public static List<SessionMessageDTO> adaptMessages(List<SessionMessage> messages) {
        List<SessionMessageDTO> list = new ArrayList<>();
        if (CollectionTool.isNotEmpty(messages)) {
            for (SessionMessage message : messages) {
                list.add(adapt(message));
            }
        }
        return list;
    }

    /**
     * 事件集合转 DTO 集合
     */
    public static List<SessionEventDTO> adaptEvents(List<SessionEvent> events) {
        List<SessionEventDTO> list = new ArrayList<>();
        if (CollectionTool.isNotEmpty(events)) {
            for (SessionEvent event : events) {
                list.add(adapt(event));
            }
        }
        return list;
    }


    /**
     * 时间格式化：空值返回 null（生成中消息的 endedAt 为空）
     */
    private static String format(java.util.Date date) {
        return date == null ? null : DateTool.formatDateTime(date);
    }
}
