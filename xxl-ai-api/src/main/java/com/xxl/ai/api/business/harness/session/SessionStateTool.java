package com.xxl.ai.api.business.harness.session;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.xxl.ai.api.business.session.constant.SessionMessageStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionEventStatusEnum;
import com.xxl.ai.api.business.session.constant.SessionEventTypeEnum;
import com.xxl.ai.api.business.session.constant.SessionStatusEnum;
import com.xxl.ai.api.business.session.mapper.SessionEventMapper;
import com.xxl.ai.api.business.session.mapper.SessionMapper;
import com.xxl.ai.api.business.session.mapper.SessionMessageMapper;
import com.xxl.ai.api.business.session.model.entity.Session;
import com.xxl.ai.api.business.session.model.entity.SessionEvent;
import com.xxl.ai.api.business.session.model.vo.SessionContext;
import com.xxl.ai.api.business.session.model.vo.SessionMetrics;
import jakarta.annotation.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.Date;
import java.util.List;

/**
 * 会话状态写入（harness session）
 *
 * 唯一负责 xxl_ai_session 的状态与指标快照：
 *  - 开轮运行态、终态结算；
 *  - 按模型步骤 / 工具结束增量投影指标；
 *  - 事件水位不一致时按事件全量重建；
 *  - 启动时结算遗留运行态。
 *
 * @author xxl-ai 2026-12-06
 */
@Component
public class SessionStateTool {

    private static final Logger logger = LoggerFactory.getLogger(SessionStateTool.class);

    @Resource
    private SessionMapper sessionMapper;
    @Resource
    private SessionMessageMapper sessionMessageMapper;
    @Resource
    private SessionEventMapper sessionEventMapper;

    /**
     * 开轮刷新轮次：turns = 用户消息数
     */
    public void applyTurnCount(long sessionId) {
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
    public void applyContextWindow(long sessionId, int window) {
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
    public void applyContextBreakdown(long sessionId, int systemTokens, int toolTokens, int messageTokens) {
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
    public void applyModel(long sessionId, long eventId, String tokenData, long durationMs) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.parse(session.getMetricsJson());
        // 模型事件在步骤开始时创建，ID 可能小于本轮工具事件；
        // 工具先结束会推进 lastEventId，因此这里不能按水位跳过模型统计。
        SessionContext context = SessionContext.parse(session.getContextJson());
        long[] tokens = parseTokens(tokenData);

        metrics.setSteps(metrics.getSteps() + 1);
        metrics.setModelMs(metrics.getModelMs() + Math.max(durationMs, 0));
        metrics.setInputTokens(metrics.getInputTokens() + tokens[0]);
        metrics.setCacheReadTokens(metrics.getCacheReadTokens() + tokens[1]);
        metrics.setCacheWriteTokens(metrics.getCacheWriteTokens() + tokens[2]);
        metrics.setOutputTokens(metrics.getOutputTokens() + tokens[3]);
        metrics.setTotalTokens(metrics.getTotalTokens() + tokens[4]);
        metrics.setLastEventId(Math.max(metrics.getLastEventId(), eventId));
        // 上下文已用取「供应商上报的提示词 Token」与「请求组成估算」的较大值：
        // 供应商未上报用量（失败请求 / 流中断）时保留估算值，避免占用被清零
        long promptTokens = tokens[0] + tokens[1] + tokens[2];
        context.setUsed((int) Math.max(context.getUsed(), promptTokens));
        refreshBreakdown(context);

        sessionMapper.updateMetrics(sessionId, metrics.toJson(), context.toJson());
    }

    /**
     * 工具结束：工具耗时与事件水位
     */
    public void applyTool(long sessionId, long eventId, long durationMs) {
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
    public void applyWatermark(long sessionId, long eventId) {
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
     * 终态结算：仍有 running 消息时保持 running，否则写入本轮终态
     */
    public void settle(long sessionId, SessionStatusEnum status) {
        if (sessionId <= 0 || status == null) {
            return;
        }
        int running = sessionMessageMapper.countBySessionIdAndStatus(sessionId, SessionMessageStatusEnum.RUNNING.getCode());
        String target = running > 0 ? SessionStatusEnum.RUNNING.getCode() : status.getCode();
        sessionMapper.updateStatus(sessionId, target);
        sessionMapper.touch(sessionId);
    }

    /**
     * 启动结算：遗留 running 消息 → error、running 事件 → aborted、running 会话 → failed
     */
    public void settleInterrupted() {
        Date now = new Date();
        sessionMessageMapper.finishRunning(SessionMessageStatusEnum.ERROR.getCode(), now);
        sessionEventMapper.finishRunning(SessionEventStatusEnum.ABORTED.getCode(), now);
        sessionMapper.finishRunning(SessionStatusEnum.FAILED.getCode());
        logger.info("会话遗留运行态已结算: message=error, event=aborted, session=failed");
    }

    /**
     * 打开会话时校验指标水位：不一致（崩溃 / 删除消息 / 手工清理）则全量重建
     */
    public void ensure(long sessionId) {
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
            rebuild(sessionId);
        }
    }

    /**
     * 按事件全量重建指标与上下文
     */
    public void rebuild(long sessionId) {
        Session session = sessionMapper.load(sessionId);
        if (session == null) {
            return;
        }
        SessionMetrics metrics = SessionMetrics.empty();
        SessionContext context = SessionContext.empty();
        // 重建只重算 Token 用量，保留模型上下文窗口与分项配置
        SessionContext previousContext = SessionContext.parse(session.getContextJson());
        context.setWindow(previousContext.getWindow());
        context.setBreakdown(previousContext.getBreakdown());
        /* 供应商未上报用量的失败步骤不参与上下文占用，保留最近一次请求组成估算 */
        context.setUsed(previousContext.getUsed());
        List<SessionEvent> events = sessionEventMapper.listBySessionId(sessionId);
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
                context.setUsed((int) Math.max(context.getUsed(), tokens[0] + tokens[1] + tokens[2]));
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
     * 读取会话上下文快照（不存在返回空）
     */
    public SessionContext contextOf(Session session) {
        return SessionContext.parse(session == null ? null : session.getContextJson());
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
