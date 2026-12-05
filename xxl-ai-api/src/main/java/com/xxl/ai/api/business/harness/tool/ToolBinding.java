package com.xxl.ai.api.business.harness.tool;

/**
 * 工具装配绑定：工具实例 + 运行时来源（内置 / MCP）
 *
 * 来源由装配方显式提供，执行追踪与事件落库直接使用，禁止再由工具名推断。
 *
 * @author xxl-ai 2026-12-06
 */
public record ToolBinding(Object tool, String source) {
}
