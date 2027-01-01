package com.xxl.ai.api.business.harness.session;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.xxl.ai.api.business.harness.tool.ToolCallEvent;
import com.xxl.ai.api.business.schedule.scheduler.ScheduleLogWatchTool;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionEventTypeEnum;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionEventMapper;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.entity.SessionMessage;
import com.xxl.ai.api.business.session.model.vo.SessionContext;
import com.xxl.ai.api.business.session.model.vo.SessionMetrics;
import com.xxl.tool.core.StringTool;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 会话数据工具（harness session）：助手消息回写、执行事件写入、会话状态与指标维护
 *
 * 单一入口维护运行时三张表的数据：
 *  - 消息：正文快照、终态回填与状态置位；
 *  - 事件：模型步骤、工具调用、运行提示与错误；
 *  - 状态：开轮轮次、会话终态，以及按事件增量投影的指标与上下文快照。
 *
 * @author xxl-ai 2026-12-12
 */
@Component
public class SessionTool {

    private static final Logger logger = LoggerFactory.getLogger(SessionTool.class);

    private static final Gson GSON = new Gson();

    @Resource
    private SessionMapper sessionMapper;
    @Resource
    private SessionMessageMapper sessionMessageMapper;
    @Resource
    private SessionEventMapper sessionEventMapper;
    @Resource
    private ScheduleLogWatchTool scheduleLogWatchTool;

    // ==================== 消息回写 ====================

    /**
     * 回填助手消息终态（内容、失败原因、状态、结束时间）
     *
     * @return 受影响行数（0 表示消息已被其它路径收尾）
     */
    public int saveMessage(long msgId, String content, String error, String status, Date endedAt) {
        return sessionMessageMapper.updateAssistant(msgId, content == null ? "" : content,
                StringTool.isBlank(error) ? null : error, status,
                endedAt == null ? new Date() : endedAt);
    }

    /**
     * 仅置消息状态（不改正文，用于用户主动终止）
     *
     * @return 受影响行数（0 表示消息已被其它路径收尾）
     */
    public int updateMessageStatus(long msgId, String status, Date endedAt) {
        return sessionMessageMapper.updateStatus(msgId, status, endedAt == null ? new Date() : endedAt);
    }

    /**
     * 运行中消息是否已超过任务总时长阈值（时间比较在 DB 内完成，避免跨时钟域偏差）
     */
    public boolean isStale(long msgId, long timeoutSeconds) {
        return sessionMessageMapper.countStale(msgId, timeoutSeconds) > 0;
    }

    /**
     * 超时收尾：以 DB 条件更新抢占唯一收尾权，成功后再补写超时事件与会话终态
     *
     * @return 是否由本次调用完成超时收尾
     */
    public boolean timeoutIfStale(SessionMessage msg, long timeoutSeconds, String notice) {
        if (msg == null) {
            return false;
        }
        int rows = sessionMessageMapper.markTimeoutIfStale(msg.getId(), notice, timeoutSeconds);
        if (rows <= 0) {
            return false;
        }
        finishEventsByMessageIds(List.of(msg.getId()), SessionEventStatusEnum.ABORTED.getCode());
        long eventId = appendErrorEvent(msg.getSessionId(), msg.getId(), 0, notice);
        applySessionWatermark(msg.getSessionId(), eventId);
        finishSession(msg.getSessionId(), SessionStatusEnum.FAILED);
        return true;
    }

    /**
     * 生成中正文快照：回写已生成内容（不改状态），进程异常退出后仍可恢复
     */
    public void snapshotMessage(long msgId, String content) {
        try {
            sessionMessageMapper.updateSnapshot(msgId, content == null ? "" : content);
        } catch (Exception e) {
            logger.warn("助手消息快照回写失败, msgId={}, err={}", msgId, e.getMessage());
        }
    }

    // ==================== 事件写入 ====================

    /**
     * 模型步骤开始
     */
    public long startModelEvent(long sessionId, long messageId, int stepNo, String llmData) {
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
    public void snapshotModelEvent(long eventId, String llmData) {
        try {
            sessionEventMapper.updateSnapshot(eventId, llmData);
        } catch (Exception ignored) {
            // 快照失败不影响生成主流程
        }
    }

    /**
     * 模型步骤结束
     */
    public void finishModelEvent(long eventId, String llmData,
                            String tokenData, long durationMs, String status) {
        sessionEventMapper.updateModel(eventId, llmData,
                tokenData, Math.max(durationMs, 0), status, new Date());
    }

    /**
     * 工具调用开始
     */
    public long startToolEvent(long sessionId, long messageId, int stepNo, ToolCallEvent event) {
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
    public void finishToolEvent(long eventId, ToolCallEvent startEvent, ToolCallEvent endEvent) {
        sessionEventMapper.updateTool(eventId, toolData(startEvent, endEvent),
                Math.max(endEvent.durationMs(), 0), endEvent.status(), new Date());
    }

    /**
     * 运行提示
     */
    public long appendNoticeEvent(long sessionId, long messageId, int stepNo, String content) {
        return appendText(sessionId, messageId, stepNo, SessionEventTypeEnum.NOTICE,
                SessionEventStatusEnum.SUCCESS, content);
    }

    /**
     * 失败重试提示
     */
    public long appendRetryEvent(long sessionId, long messageId, int stepNo, String content) {
        return appendText(sessionId, messageId, stepNo, SessionEventTypeEnum.RETRY,
                SessionEventStatusEnum.SUCCESS, content);
    }

    /**
     * 失败提示
     */
    public long appendErrorEvent(long sessionId, long messageId, int stepNo, String content) {
        return appendText(sessionId, messageId, stepNo, SessionEventTypeEnum.ERROR,
                SessionEventStatusEnum.ERROR, content);
    }

    /**
     * 按消息批量置位未完成事件，避免永远处于运行中
     */
    public void finishEventsByMessageIds(List<Long> messageIds, String status) {
        if (messageIds == null || messageIds.isEmpty()) {
            return;
        }
        sessionEventMapper.finishByMessageIds(messageIds, status, new Date());
    }

    /**
     * 写入文本类事件（notice / retry / error）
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

    // ==================== 状态与指标 ====================

    /**
     * 开轮刷新轮次：turns = 用户消息数
     */
    public void applySessionTurnCount(long sessionId) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        metrics.setTurns(sessionMessageMapper.countUserBySessionId(sessionId));
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), contextJson(session));
    }

    /**
     * 写入当前模型上下文窗口：供会话观测的「上下文已用」计算占比
     */
    public void applySessionContextWindow(long sessionId, int window) {
        if (sessionId <= 0 || window <= 0) {
            return;
        }
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionContext context = SessionContext.parse(session.getContextJson());
        if (context.getWindow() == window) {
            return;
        }
        context.setWindow(window);
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), context.toJson());
    }

    /**
     * 写入上下文分项估算：系统提示词 / 工具定义 / 会话消息，
     * 同时以三者之和作为上下文已用，供应商未上报用量时（如请求失败）仍有可展示的占用
     */
    public void applySessionContextBreakdown(long sessionId, int systemTokens, int toolTokens, int messageTokens) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionContext context = SessionContext.parse(session.getContextJson());
        SessionContext.Breakdown breakdown = new SessionContext.Breakdown();
        breakdown.setSystemTokens(Math.max(systemTokens, 0));
        breakdown.setToolTokens(Math.max(toolTokens, 0));
        context.setBreakdown(breakdown);
        context.setUsed(Math.max(messageTokens, 0) + breakdown.getSystemTokens() + breakdown.getToolTokens());
        refreshBreakdown(context);
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), context.toJson());
    }

    /**
     * 模型步骤结束：步数 / 耗时 / Token / 上下文 / 事件水位
     */
    public void applySessionModelEvent(long sessionId, long eventId, String tokenData, long durationMs) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        // 模型事件在步骤开始时创建，ID 可能小于本轮工具事件；
        // 工具先结束会推进 lastEventId，因此这里不能按水位跳过模型统计。
        long[] tokens = parseTokens(tokenData);

        metrics.setSteps(metrics.getSteps() + 1);
        metrics.setModelMs(metrics.getModelMs() + Math.max(durationMs, 0));
        metrics.setInputTokens(metrics.getInputTokens() + tokens[0]);
        metrics.setCacheReadTokens(metrics.getCacheReadTokens() + tokens[1]);
        metrics.setCacheWriteTokens(metrics.getCacheWriteTokens() + tokens[2]);
        metrics.setOutputTokens(metrics.getOutputTokens() + tokens[3]);
        metrics.setTotalTokens(metrics.getTotalTokens() + tokens[4]);
        metrics.setLastEventId(Math.max(metrics.getLastEventId(), eventId));
        // 上下文占用只认 applyContextBreakdown 的请求组成估算：
        // 供应商上报的是本轮工具轮次的累计用量，用于计费，不代表当前上下文规模
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), contextJson(session));
    }

    /**
     * 工具结束：工具耗时与事件水位
     */
    public void applySessionToolEvent(long sessionId, long eventId, long durationMs) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        if (eventId <= metrics.getLastEventId()) {
            return;
        }
        metrics.setToolMs(metrics.getToolMs() + Math.max(durationMs, 0));
        metrics.setLastEventId(eventId);
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), contextJson(session));
    }

    /**
     * 仅推进事件水位（notice / error 等不参与指标的终态事件）
     */
    public void applySessionWatermark(long sessionId, long eventId) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        if (eventId <= metrics.getLastEventId()) {
            return;
        }
        metrics.setLastEventId(eventId);
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), contextJson(session));
    }

    /**
     * 置会话终态：仍有 running 消息时保持 running，否则写入本轮终态
     *
     * 只允许 running → 终态迁移：会话已被其它收尾线程写入终态时不再覆盖，避免终止状态被迟到的成功收尾改写。
     */
    public void finishSession(long sessionId, SessionStatusEnum status) {
        if (sessionId <= 0 || status == null) {
            return;
        }
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        int running = sessionMessageMapper.countBySessionIdAndStatus(sessionId, SessionMessageStatusEnum.RUNNING.getCode());
        String target = running > 0 ? SessionStatusEnum.RUNNING.getCode() : status.getCode();
        String current = session.getStatus();
        if (!SessionStatusEnum.RUNNING.getCode().equals(current) && !target.equals(current)) {
            return;
        }
        sessionMapper.updateStatus(sessionId, target);
        sessionMapper.touch(sessionId);

        // 会话进入终态后立即回填定时任务日志，巡检仍保留作异常兜底
        if (!SessionStatusEnum.RUNNING.getCode().equals(target)) {
            try {
                scheduleLogWatchTool.watchBySession(sessionId);
            } catch (Exception e) {
                logger.warn("定时任务日志即时回填失败, sessionId={}, err={}", sessionId, e.getMessage());
            }
        }

    }

    /**
     * 打开会话时校验指标水位：不一致（崩溃 / 删除消息 / 手工清理）则全量重建
     */
    public void ensureSession(long sessionId) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        // 生成中不重建：事件已落库但指标尚未回填时重建会与 worker 增量写入重复累计
        if (sessionMessageMapper.countBySessionIdAndStatus(sessionId,
                SessionMessageStatusEnum.RUNNING.getCode()) > 0) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        Long maxEventId = sessionEventMapper.maxIdBySessionId(sessionId);
        long watermark = maxEventId == null ? 0L : maxEventId;
        int turns = sessionMessageMapper.countUserBySessionId(sessionId);
        int modelEvents = sessionEventMapper.countBySessionIdAndType(sessionId,
                SessionEventTypeEnum.MODEL.getCode());
        if (metrics.getLastEventId() != watermark || metrics.getTurns() != turns
                || metrics.getSteps() != modelEvents) {
            rebuildSession(sessionId);
        }
    }

    /**
     * 按事件全量重建指标与上下文
     */
    public void rebuildSession(long sessionId) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.empty();
        SessionContext context = SessionContext.empty();
        // 重建只重算 Token 用量，保留模型上下文窗口、分项与最近一次请求组成估算
        SessionContext previousContext = SessionContext.parse(session.getContextJson());
        context.setWindow(previousContext.getWindow());
        context.setBreakdown(previousContext.getBreakdown());
        context.setUsed(previousContext.getUsed());
        /* 聚合只取指标列，不读取 llm_data / tool_data 大字段 */
        List<SessionEvent> events = sessionEventMapper.listMetricsBySessionId(sessionId);
        for (SessionEvent event : events) {
            if (SessionEventTypeEnum.MODEL.getCode().equals(event.getEventType())) {
                long[] tokens = parseTokens(event.getTokenData());
                metrics.setSteps(metrics.getSteps() + 1);
                metrics.setModelMs(metrics.getModelMs() + Math.max(event.getDurationMs(), 0));
                metrics.setInputTokens(metrics.getInputTokens() + tokens[0]);
                metrics.setCacheReadTokens(metrics.getCacheReadTokens() + tokens[1]);
                metrics.setCacheWriteTokens(metrics.getCacheWriteTokens() + tokens[2]);
                metrics.setOutputTokens(metrics.getOutputTokens() + tokens[3]);
                metrics.setTotalTokens(metrics.getTotalTokens() + tokens[4]);
            } else if (SessionEventTypeEnum.TOOL.getCode().equals(event.getEventType())) {
                metrics.setToolMs(metrics.getToolMs() + Math.max(event.getDurationMs(), 0));
            }
            metrics.setLastEventId(Math.max(metrics.getLastEventId(), event.getId()));
        }
        metrics.setTurns(sessionMessageMapper.countUserBySessionId(sessionId));
        refreshBreakdown(context);
        sessionMapper.updateMetrics(sessionId, metrics.toJson(), context.toJson());
    }

    /**
     * 按最新已用 Token 刷新对话消息分项
     */
    private static void refreshBreakdown(SessionContext context) {
        SessionContext.Breakdown breakdown = context.getBreakdown();
        if (breakdown == null) {
            return;
        }
        breakdown.setMessageTokens(Math.max(0,
                context.getUsed() - breakdown.getSystemTokens() - breakdown.getToolTokens()));
    }

    /**
     * 上下文 JSON：会话为空时返回空上下文
     */
    private static String contextJson(Session session) {
        return session.getContextJson() == null ? SessionContext.empty().toJson() : session.getContextJson();
    }

    /**
     * 解析 Token JSON：input / cacheRead / cacheWrite / output / totalTokens
     */
    private static long[] parseTokens(String tokenData) {
        long[] tokens = new long[5];
        if (tokenData == null || tokenData.isBlank()) {
            return tokens;
        }
        try {
            JsonObject json = JsonParser.parseString(tokenData).getAsJsonObject();
            tokens[0] = longOf(json, "input");
            tokens[1] = longOf(json, "cacheRead");
            tokens[2] = longOf(json, "cacheWrite");
            tokens[3] = longOf(json, "output");
            tokens[4] = longOf(json, "totalTokens");
        } catch (Exception ignored) {
            // 非法 Token JSON 按 0 处理，不阻断生成主流程
        }
        return tokens;
    }

    /**
     * 读取非负数值
     */
    private static long longOf(JsonObject json, String key) {
        try {
            return json.has(key) ? Math.max(json.get(key).getAsLong(), 0) : 0;
        } catch (Exception e) {
            return 0;
        }
    }

}
