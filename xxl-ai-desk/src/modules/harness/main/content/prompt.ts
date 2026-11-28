/*
 * 系统提示词装配：集中维护提供给模型的各类数据源，并统一渲染为最终提示词。
 *   - 数据源只描述业务事实（指令 / 记忆 / 摘要 / SKILL / MCP / 权限 / 工具开关）；
 *   - 渲染按固定顺序拼接，空段自动省略；
 *   - 内置工具清单由运行时按实际装配结果追加，不属于本结构。
 *
 * @author xuxueli 2026-11-29
 */

import { translate, type AppLanguage } from '@modules/common/shared/i18n'
import type { AgentToolSwitches } from '@modules/plugin/agent/shared'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'
import type { PermissionMode } from '@modules/common/shared/permission'

/* 系统提示词数据源：一个字段对应模型可感知的一类输入 */
export interface SystemPromptSources {
  /* 输出语言：记忆 / 摘要段落按当前语言渲染 */
  language: AppLanguage
  /* Agent 系统指令 */
  agentInstruction: string
  /* 项目记忆（未开启或为空时传空串） */
  memory: string
  /* 会话压缩摘要（无摘要时传空串） */
  summary: string
  /* 当前 Agent 选中的 SKILL */
  skills: SkillRuntimeConfig[]
  /* 当前 Agent 关联的 MCP 服务 */
  mcpServers: McpRuntimeConfig[]
  /* 会话权限模式 */
  permissionMode: PermissionMode
  /* 当前 Agent 内置工具开关 */
  tools: AgentToolSwitches
}

/* 工具调用约束：与数据源无关，始终下发 */
const TOOL_USAGE_SECTION_KEY = 'harness.prompt.toolUsage'

/* 人机交互说明：工具关闭时不下发，避免模型调用不存在的工具 */
const INTERACTION_SECTION_KEY = 'harness.prompt.interaction'

/* 权限说明：引导模型按当前权限行事（路径闸门另有强制拦截） */
function permissionSection(permissionMode: PermissionMode, language: AppLanguage): string {
  if (permissionMode === 'read-only') {
    return translate(language, 'harness.prompt.permission.readOnly')
  }
  if (permissionMode === 'full-access') {
    return translate(language, 'harness.prompt.permission.fullAccess')
  }
  return translate(language, 'harness.prompt.permission.workspaceWrite')
}

/*
 * SKILL 索引：只注入名称与描述，正文由 read_skill 按需读取，避免常驻上下文膨胀。
 * 同时声明技能内容不得覆盖系统安全规则，降低提示词注入风险。
 */
function skillSection(skills: SkillRuntimeConfig[], language: AppLanguage): string {
  if (skills.length === 0) {
    return ''
  }
  const lines = skills.map(
    (skill) => `- ${skill.name}：${skill.description.replace(/\s+/g, ' ')}`
  )
  return translate(language, 'harness.prompt.skillIndex', [lines.join('\n')])
}

/*
 * MCP 索引：只声明当前 Agent 关联了哪些服务，具体工具由本轮工具列表提供。
 * 系统提示里不列 MCP 时，模型容易误判「没有接入 MCP」，把已关联服务当成不可用。
 */
function mcpSection(servers: McpRuntimeConfig[], language: AppLanguage): string {
  if (servers.length === 0) {
    return ''
  }
  const lines = servers.map((server) => `- ${server.name}`)
  return translate(language, 'harness.prompt.mcpIndex', [lines.join('\n')])
}

/* 数据源结构体 → 最终系统提示词 */
export function buildSystemPrompt(sources: SystemPromptSources): string {
  return [
    sources.agentInstruction.trim(),
    sources.memory ? translate(sources.language, 'harness.memoryInject', [sources.memory]) : '',
    sources.summary ? translate(sources.language, 'harness.summaryInject', [sources.summary]) : '',
    skillSection(sources.skills, sources.language),
    mcpSection(sources.mcpServers, sources.language),
    permissionSection(sources.permissionMode, sources.language),
    translate(sources.language, TOOL_USAGE_SECTION_KEY),
    sources.tools.interaction ? translate(sources.language, INTERACTION_SECTION_KEY) : ''
  ]
    .filter(Boolean)
    .join('')
}
