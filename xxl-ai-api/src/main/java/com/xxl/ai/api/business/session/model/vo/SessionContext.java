package com.xxl.ai.api.business.session.model.vo;

import com.google.gson.Gson;
import com.xxl.tool.core.StringTool;

/**
 * 会话上下文快照（context_json 的结构化视图）
 *
 * @author xxl-ai 2026-12-06
 */
public class SessionContext {

    private static final Gson GSON = new Gson();

    private int used;       /* 最近一次模型响应的输入 token */
    private int window;     /* 上下文窗口；0 表示未知 */
    private Breakdown breakdown; /* 上下文分项估算：系统提示词 / 工具定义 / 对话消息 */

    /**
     * 空上下文
     */
    public static SessionContext empty() {
        return new SessionContext();
    }

    /**
     * 解析上下文 JSON：空值/非法一律返回空上下文
     */
    public static SessionContext parse(String json) {
        if (StringTool.isBlank(json)) {
            return empty();
        }
        try {
            SessionContext parsed = GSON.fromJson(json, SessionContext.class);
            if (parsed == null) {
                return empty();
            }
            parsed.used = Math.max(parsed.used, 0);
            parsed.window = Math.max(parsed.window, 0);
            if (parsed.breakdown != null) {
                parsed.breakdown.systemTokens = Math.max(parsed.breakdown.systemTokens, 0);
                parsed.breakdown.toolTokens = Math.max(parsed.breakdown.toolTokens, 0);
                parsed.breakdown.messageTokens = Math.max(parsed.breakdown.messageTokens, 0);
            }
            return parsed;
        } catch (Exception e) {
            return empty();
        }
    }

    /**
     * 序列化为 JSON
     */
    public String toJson() {
        return GSON.toJson(this);
    }

    public int getUsed() {
        return used;
    }

    public void setUsed(int used) {
        this.used = used;
    }

    public int getWindow() {
        return window;
    }

    public void setWindow(int window) {
        this.window = window;
    }

    public Breakdown getBreakdown() {
        return breakdown;
    }

    public void setBreakdown(Breakdown breakdown) {
        this.breakdown = breakdown;
    }

    /**
     * 上下文分项估算值
     */
    public static class Breakdown {

        private int systemTokens;   /* 系统提示词估算 token */
        private int toolTokens;     /* 工具定义估算 token */
        private int messageTokens;  /* 对话消息估算 token */

        public int getSystemTokens() {
            return systemTokens;
        }

        public void setSystemTokens(int systemTokens) {
            this.systemTokens = systemTokens;
        }

        public int getToolTokens() {
            return toolTokens;
        }

        public void setToolTokens(int toolTokens) {
            this.toolTokens = toolTokens;
        }

        public int getMessageTokens() {
            return messageTokens;
        }

        public void setMessageTokens(int messageTokens) {
            this.messageTokens = messageTokens;
        }

    }

}
