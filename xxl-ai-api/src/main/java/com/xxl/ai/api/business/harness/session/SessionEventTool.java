package com.xxl.ai.api.business.harness.session;

import com.google.gson.Gson;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionEventTypeEnum;
import com.xxl.ai.api.business.session.mapper.SessionEventMapper;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Component;

import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 会话事件写入（harness session）
 *
 * 负责把一轮生成过程落为事件：模型步骤、工具调用、运行提示与错误。
 * 只做事件行写入，不计算会话指标（由 SessionStateTool 负责）。
 *
 * @author xxl-ai 2026-12-06
 */
@Component
public class SessionEventTool {

    private static final Gson GSON = new Gson();

    @Resource
    private SessionEventMapper sessionEventMapper;

    /**
     * 模型步骤开始
     */
    public long startModel(long sessionId, long messageId, int stepNo, String llmData) {
        SessionEvent event = new SessionEvent();
        event.setSessionId(sessionId);
        event.setMessageId(messageId);
        event.setEventType(SessionEventTypeEnum.MODEL.getCode());
        event.setStatus(SessionEventStatusEnum.RUNNING.getCode());
        event.setStepNo(stepNo);
        event.setLlmData(llmData);
        event.setStartedAt(new Date());
        sessionEventMapper.insert(event);
        return event.getId();
    }

    /**
     * 模型步骤生成中快照（不改状态）
     */
    public void snapshotModel(long eventId, String llmData) {
        try {
            sessionEventMapper.updateSnapshot(eventId, llmData);
        } catch (Exception ignored) {
            // 快照失败不影响生成主流程
        }
    }

    /**
     * 模型步骤结束
     */
    public void finishModel(long eventId, String llmData,
                            String tokenData, long durationMs, String status) {
        sessionEventMapper.updateModel(eventId, llmData,
                tokenData, Math.max(durationMs, 0), status, new Date());
    }

    /**
     * 工具调用开始
     */
    public long startTool(long sessionId, long messageId, int stepNo, ToolCallEvent event) {
        SessionEvent sessionEvent = new SessionEvent();
        sessionEvent.setSessionId(sessionId);
        sessionEvent.setMessageId(messageId);
        sessionEvent.setEventType(SessionEventTypeEnum.TOOL.getCode());
        sessionEvent.setStatus(SessionEventStatusEnum.RUNNING.getCode());
        sessionEvent.setStepNo(stepNo);
        sessionEvent.setToolData(toolData(event, null));
        sessionEvent.setStartedAt(new Date());
        sessionEventMapper.insert(sessionEvent);
        return sessionEvent.getId();
    }

    /**
     * 工具调用结束
     *
     * @param startEvent 开始事件（提供 name/label/args）
     * @param endEvent   结束事件（提供 result/details/status/durationMs）
     */
    public void finishTool(long eventId, ToolCallEvent startEvent, ToolCallEvent endEvent) {
        sessionEventMapper.updateTool(eventId, toolData(startEvent, endEvent),
                Math.max(endEvent.durationMs(), 0), endEvent.status(), new Date());
    }

    /**
     * 运行提示
     */
    public long appendNotice(long sessionId, long messageId, int stepNo, String content) {
        return appendText(sessionId, messageId, stepNo, SessionEventTypeEnum.NOTICE,
                SessionEventStatusEnum.SUCCESS, content);
    }

    /**
     * 失败重试提示
     */
    public long appendRetry(long sessionId, long messageId, int stepNo, String content) {
        return appendText(sessionId, messageId, stepNo, SessionEventTypeEnum.RETRY,
                SessionEventStatusEnum.SUCCESS, content);
    }

    /**
     * 失败提示
     */
    public long appendError(long sessionId, long messageId, int stepNo, String content) {
        return appendText(sessionId, messageId, stepNo, SessionEventTypeEnum.ERROR,
                SessionEventStatusEnum.ERROR, content);
    }

    /**
     * 会话结算：把仍处于 running 的事件收敛到终态
     */
    public void finishBySession(long sessionId, String status) {
        sessionEventMapper.finishBySession(sessionId, status, new Date());
    }

    /**
     * 按消息批量收敛 running 事件
     */
    public void finishByMessageIds(List<Long> messageIds, String status) {
        if (messageIds == null || messageIds.isEmpty()) {
            return;
        }
        sessionEventMapper.finishByMessageIds(messageIds, status, new Date());
    }

    /**
     * 写入文本类事件（notice / error）
     */
    private long appendText(long sessionId, long messageId, int stepNo,
                            SessionEventTypeEnum type, SessionEventStatusEnum status,
                            String content) {
        SessionEvent event = new SessionEvent();
        event.setSessionId(sessionId);
        event.setMessageId(messageId);
        event.setEventType(type.getCode());
        event.setStatus(status.getCode());
        event.setStepNo(stepNo);
        if (SessionEventTypeEnum.ERROR == type) {
            event.setError(nullSafe(content));
        } else {
            event.setNotice(nullSafe(content));
        }
        Date now = new Date();
        event.setStartedAt(now);
        event.setEndedAt(now);
        sessionEventMapper.insert(event);
        return event.getId();
    }

    /**
     * 工具调用数据 JSON：开始事件提供入参，结束事件提供结果
     */
    private static String toolData(ToolCallEvent startEvent, ToolCallEvent endEvent) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("id", startEvent.id());
        data.put("name", startEvent.name());
        if (startEvent.source() != null) {
            data.put("source", startEvent.source());
        }
        if (startEvent.label() != null) {
            data.put("label", startEvent.label());
        }
        if (startEvent.args() != null) {
            data.put("args", startEvent.args());
        }
        if (endEvent != null && endEvent.result() != null) {
            data.put("result", endEvent.result());
        }
        if (endEvent != null && endEvent.details() != null) {
            data.put("details", endEvent.details());
        }
        return GSON.toJson(data);
    }

    /**
     * null 安全字符串
     */
    private static String nullSafe(String value) {
        return value == null ? "" : value;
    }

}
