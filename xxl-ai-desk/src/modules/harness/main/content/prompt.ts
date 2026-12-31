/*
 * 系统提示词装配：集中维护提供给模型的各类数据源，并统一渲染为最终提示词。
 *   - 数据源只描述业务事实（指令 / 记忆 / 摘要 / SKILL / MCP / 权限 / 工具开关）；
 *   - 每个段落一个纯函数，统一从数据源取值，无需下发时返回空串；
 *   - 静态段与动态段分离：动态记忆 / 摘要由运行时拼在内置工具清单之后，避免刷新时击穿静态前缀缓存；
 *   - 内置工具清单由运行时按实际装配结果追加，不属于本结构。
 *
 * @author xuxueli 2026-11-29
 */

import { translate, type AppLanguage } from '@modules/common/shared/i18n'
import type { AgentToolSwitches } from '@modules/plugin/agent/shared'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'

/* 系统提示词数据源：一个字段对应模型可感知的一类输入 */
export interface SystemPromptSources {
  /* 输出语言：记忆 / 摘要段落按当前语言渲染 */
  language: AppLanguage
  /* Agent 系统指令 */
  agentInstruction: string
  /* 长期记忆（未开启或为空时传空串） */
  memory: string
  /* 会话压缩摘要（无摘要时传空串） */
  summary: string
  /* 当前 Agent 选中的 SKILL */
  skills: SkillRuntimeConfig[]
  /* 当前 Agent 关联的 MCP 服务 */
  mcpServers: McpRuntimeConfig[]
  /* 会话资源权限 */
  resourcePermission: ResourcePermission
  /* 当前 Agent 内置工具开关 */
  tools: AgentToolSwitches
}

/* 段落渲染器：统一入参为数据源，返回空串表示该段不下发 */
type PromptSection = (sources: SystemPromptSources) => string

/* Agent 指令：原样注入，去掉首尾空白 */
function instructionSection(sources: SystemPromptSources): string {
  return sources.agentInstruction.trim()
}

/* 长期记忆：未开启或为空时省略 */
function memorySection(sources: SystemPromptSources): string {
  return sources.memory
    ? translate(sources.language, 'harness.memoryInject', [sources.memory])
    : ''
}

/* 会话摘要：无摘要时省略 */
function summarySection(sources: SystemPromptSources): string {
  return sources.summary
    ? translate(sources.language, 'harness.summaryInject', [sources.summary])
    : ''
}

/*
 * SKILL 索引：只注入名称与描述，正文由 read_skill 按需读取，避免常驻上下文膨胀。
 * 同时声明技能内容不得覆盖系统安全规则，降低提示词注入风险。
 */
function skillSection(sources: SystemPromptSources): string {
  if (sources.skills.length === 0) {
    return ''
  }
  const lines = sources.skills.map(
    (skill) => `- ${skill.name}：${skill.description.replace(/\s+/g, ' ')}`
  )
  return translate(sources.language, 'harness.prompt.skillIndex', [lines.join('\n')])
}

/*
 * MCP 索引：只声明当前 Agent 关联了哪些服务，具体工具由本轮工具列表提供。
 * 系统提示里不列 MCP 时，模型容易误判「没有接入 MCP」，把已关联服务当成不可用。
 */
function mcpSection(sources: SystemPromptSources): string {
  if (sources.mcpServers.length === 0) {
    return ''
  }
  const lines = sources.mcpServers.map((server) => `- ${server.name}`)
  return translate(sources.language, 'harness.prompt.mcpIndex', [lines.join('\n')])
}

/* 是否存在可用工具：任一内置工具域、技能或 MCP 存在即视为有工具 */
function hasTools(sources: SystemPromptSources): boolean {
  return (
    Object.values(sources.tools).some(Boolean) ||
    sources.skills.length > 0 ||
    sources.mcpServers.length > 0
  )
}

/* 权限说明：引导模型按当前权限行事（路径闸门另有强制拦截），无工具时省略 */
function resourcePermissionSection(sources: SystemPromptSources): string {
  if (!hasTools(sources)) {
    return ''
  }
  if (sources.resourcePermission === 'read-only') {
    return translate(sources.language, 'harness.prompt.resourcePermission.readOnly')
  }
  if (sources.resourcePermission === 'full-access') {
    return translate(sources.language, 'harness.prompt.resourcePermission.fullAccess')
  }
  return translate(sources.language, 'harness.prompt.resourcePermission.workspaceWrite')
}

/* 工具使用约束：仅在有工具时下发，避免模型被无意义的工具规则干扰 */
function toolUsageSection(sources: SystemPromptSources): string {
  return hasTools(sources) ? translate(sources.language, 'harness.prompt.toolUsage') : ''
}

/* 文件交付约束：仅在存在工具（内置 / 技能 / MCP）时下发，无工具会话不占用上下文 */
function fileDeliverySection(sources: SystemPromptSources): string {
  return hasTools(sources) ? translate(sources.language, 'harness.prompt.fileDelivery') : ''
}

/* 人机交互说明：工具关闭时不下发，避免模型调用不存在的工具 */
function interactionSection(sources: SystemPromptSources): string {
  return sources.tools.interaction
    ? translate(sources.language, 'harness.prompt.interaction')
    : ''
}

/* 电脑操控说明：仅在启用电脑操控工具时下发 */
function computerSection(sources: SystemPromptSources): string {
  return sources.tools.computer ? translate(sources.language, 'harness.prompt.computer') : ''
}

/* 稳定段顺序：只在配置变化时变化，作为提示词前缀 */
const STATIC_SECTIONS: PromptSection[] = [
  instructionSection,
  skillSection,
  mcpSection,
  resourcePermissionSection,
  toolUsageSection,
  fileDeliverySection,
  interactionSection,
  computerSection
]

/* 动态段顺序：记忆 / 摘要随轮次刷新，放在静态段与内置工具清单之后 */
const DYNAMIC_SECTIONS: PromptSection[] = [memorySection, summarySection]

/* 按段落顺序渲染：空段省略 */
function renderSections(
  sections: PromptSection[],
  sources: SystemPromptSources
): string {
  return sections.map((section) => section(sources))
    .filter(Boolean)
    .join('')
}

/* 数据源结构体 → 稳定系统提示词前缀 */
export function buildSystemPrompt(sources: SystemPromptSources): string {
  return renderSections(STATIC_SECTIONS, sources)
}

/* 数据源结构体 → 动态系统提示词后缀（记忆 / 摘要） */
export function buildDynamicPrompt(sources: SystemPromptSources): string {
  return renderSections(DYNAMIC_SECTIONS, sources)
}
