package com.xxl.ai.api.business.harness.tool;

/**
 * 工具调用监听器（harness 工具执行轨迹回传）
 *
 * @author xxl-ai 2026-11-29
 */
@FunctionalInterface
public interface ToolCallListener {

    /**
     * 接收一次工具调用的开始/结束事件
     */
    void onToolCall(ToolCallEvent event);

}
