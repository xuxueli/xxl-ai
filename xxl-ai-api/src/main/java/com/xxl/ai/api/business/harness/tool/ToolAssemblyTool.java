package com.xxl.ai.api.business.harness.tool;

import com.xxl.ai.api.business.agent.model.entity.Agent;
import com.xxl.ai.api.business.harness.mcp.McpToolFactory;
import com.xxl.ai.api.business.harness.runtime.RuntimeToolFactory;
import com.xxl.ai.api.business.harness.runtime.SkillShellTracker;
import com.xxl.ai.api.business.harness.skill.SkillToolFactory;
import jakarta.annotation.Resource;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * 工具装配（harness tool）
 *
 * 汇总一轮对话可用的工具：MCP 工具 + Skill 工具（无技能时不注册）+ 按 Agent 开关装配的文件/终端工具。
 * 只做装配编排，具体能力由 mcp / skill / runtime 各自实现。
 *
 * @author xxl-ai 2026-11-29
 */
@Component
public class ToolAssemblyTool {

    @Resource
    private McpToolFactory mcpToolFactory;
    @Resource
    private SkillToolFactory skillToolFactory;
    @Resource
    private RuntimeToolFactory runtimeToolFactory;

    /**
     * 装配 Agent 本轮可用工具
     */
    public Object[] build(Agent agent, SkillShellTracker tracker, String visitorId) {
        List<Object> tools = new ArrayList<>();
        tools.addAll(mcpToolFactory.buildTools(agent));
        SkillToolFactory.SkillToolSet skillToolSet = skillToolFactory.build(agent);
        if (skillToolSet.tool() != null) {
            tools.add(skillToolSet.tool());
        }
        tools.addAll(runtimeToolFactory.buildExecutorTools(agent, visitorId, tracker, skillToolSet.directories()));
        return tools.toArray();
    }

}
