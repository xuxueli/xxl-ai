package com.xxl.ai.api.business.session.model.vo;

import com.google.gson.Gson;
import com.xxl.tool.core.StringTool;

/**
 * 会话指标快照（metrics_json 的结构化视图）
 *
 * @author xxl-ai 2026-12-06
 */
public class SessionMetrics {

    private static final Gson GSON = new Gson();

    private int turns;              /* 用户轮次 */
    private int steps;              /* 真实模型响应步数 */
    private long modelMs;           /* 模型请求耗时合计 */
    private long toolMs;            /* 工具执行耗时合计 */
    private long inputTokens;       /* 未缓存输入 token */
    private long cacheReadTokens;   /* 缓存读取 token */
    private long cacheWriteTokens;  /* 缓存写入 token */
    private long outputTokens;      /* 输出 token */
    private long totalTokens;       /* 累计 token */
    private long lastEventId;       /* 指标已覆盖到的最大事件ID */

    /**
     * 空指标
     */
    public static SessionMetrics empty() {
        return new SessionMetrics();
    }

    /**
     * 解析指标 JSON：空值/非法一律返回空指标
     */
    public static SessionMetrics parse(String json) {
        if (StringTool.isBlank(json)) {
            return empty();
        }
        try {
            SessionMetrics parsed = GSON.fromJson(json, SessionMetrics.class);
            return parsed == null ? empty() : parsed.normalized();
        } catch (Exception e) {
            return empty();
        }
    }

    /**
     * 数值归零：负数与非法值按 0 处理
     */
    private SessionMetrics normalized() {
        turns = nonNegative(turns);
        steps = nonNegative(steps);
        modelMs = nonNegative(modelMs);
        toolMs = nonNegative(toolMs);
        inputTokens = nonNegative(inputTokens);
        cacheReadTokens = nonNegative(cacheReadTokens);
        cacheWriteTokens = nonNegative(cacheWriteTokens);
        outputTokens = nonNegative(outputTokens);
        totalTokens = nonNegative(totalTokens);
        lastEventId = nonNegative(lastEventId);
        return this;
    }

    private static int nonNegative(int value) {
        return Math.max(value, 0);
    }

    private static long nonNegative(long value) {
        return Math.max(value, 0);
    }

    /**
     * 序列化为 JSON
     */
    public String toJson() {
        return GSON.toJson(this);
    }

    public int getTurns() {
        return turns;
    }

    public void setTurns(int turns) {
        this.turns = turns;
    }

    public int getSteps() {
        return steps;
    }

    public void setSteps(int steps) {
        this.steps = steps;
    }

    public long getModelMs() {
        return modelMs;
    }

    public void setModelMs(long modelMs) {
        this.modelMs = modelMs;
    }

    public long getToolMs() {
        return toolMs;
    }

    public void setToolMs(long toolMs) {
        this.toolMs = toolMs;
    }

    public long getInputTokens() {
        return inputTokens;
    }

    public void setInputTokens(long inputTokens) {
        this.inputTokens = inputTokens;
    }

    public long getCacheReadTokens() {
        return cacheReadTokens;
    }

    public void setCacheReadTokens(long cacheReadTokens) {
        this.cacheReadTokens = cacheReadTokens;
    }

    public long getCacheWriteTokens() {
        return cacheWriteTokens;
    }

    public void setCacheWriteTokens(long cacheWriteTokens) {
        this.cacheWriteTokens = cacheWriteTokens;
    }

    public long getOutputTokens() {
        return outputTokens;
    }

    public void setOutputTokens(long outputTokens) {
        this.outputTokens = outputTokens;
    }

    public long getTotalTokens() {
        return totalTokens;
    }

    public void setTotalTokens(long totalTokens) {
        this.totalTokens = totalTokens;
    }

    public long getLastEventId() {
        return lastEventId;
    }

    public void setLastEventId(long lastEventId) {
        this.lastEventId = lastEventId;
    }

}
