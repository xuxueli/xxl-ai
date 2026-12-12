package com.xxl.ai.api.business.harness.tool;

/**
 * 工具调用事件（harness 工具执行轨迹）
 *
 * 开始事件携带入参与展示名，结束事件携带结果、结构化详情与耗时；同一次调用以 id 关联。
 * 事件同时用于 SSE 下发与助手消息步骤落库，展示文本已按上限截断。
 *
 * @author xxl-ai 2026-11-29
 */
public record ToolCallEvent(String id,
                            String name,
                            String status,
                            String source,
                            String label,
                            String args,
                            String result,
                            String details,
                            long durationMs) {

    /** 调用来源：内置工具（含技能） */
    public static final String SOURCE_BUILTIN = "builtin";
    /** 调用来源：MCP 工具 */
    public static final String SOURCE_MCP = "mcp";
    /** 调用来源：知识库检索（RAG 上下文装配） */
    public static final String SOURCE_RAG = "rag";

    /** 调用状态：执行中 */
    public static final String STATUS_RUNNING = "running";
    /** 调用状态：成功 */
    public static final String STATUS_SUCCESS = "success";
    /** 调用状态：失败 */
    public static final String STATUS_ERROR = "error";

}
