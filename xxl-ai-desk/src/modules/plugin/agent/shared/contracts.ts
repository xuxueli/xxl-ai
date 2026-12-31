/*
 * Agent 域跨进程契约：Agent 配置与预设标识。
 * @author xuxueli 2026-11-07
 */

/* Agent 指令长度上限（字符） */
export const AGENT_INSTRUCTION_MAX_CHARS = 2000

/* Agent 名称 / 描述长度上限（字符） */
export const AGENT_NAME_MAX_CHARS = 40
export const AGENT_DESCRIPTION_MAX_CHARS = 200

/* 新建 Agent 默认标识预设 id（自定义） */
export const DEFAULT_AGENT_AVATAR = 'custom'

/* 新 Agent 默认内置工具开关：文件与终端 / 浏览器 / 人机交互开启；电脑操控默认关闭（高敏感能力需显式开启） */
export const DEFAULT_AGENT_TOOLS: AgentToolSwitches = {
  fileTerminal: true,
  browser: true,
  computer: false,
  interaction: true
}

/* 内置工具分类固定顺序：持久化数组按此顺序序列化，DTO 按此映射为开关对象 */
export const AGENT_TOOL_KEYS = ['fileTerminal', 'browser', 'computer', 'interaction'] as const

export type AgentToolKey = (typeof AGENT_TOOL_KEYS)[number]

/* 内置工具全未选中：新建 Agent 与切换预设时重置为该状态 */
export const EMPTY_AGENT_TOOLS: AgentToolSwitches = {
  fileTerminal: false,
  browser: false,
  computer: false,
  interaction: false
}

/* Agent 内置工具分类开关 */
export interface AgentToolSwitches {
  /* 文件与终端类工具 */
  fileTerminal: boolean
  /* 浏览器类工具 */
  browser: boolean
  /* 电脑操控类工具 */
  computer: boolean
  /* 人机交互工具 */
  interaction: boolean
}

/* 内置工具开关 → JSON 数组（固定顺序，只存开启项） */
export function serializeAgentTools(tools: AgentToolSwitches): string {
  return JSON.stringify(AGENT_TOOL_KEYS.filter((key) => tools[key]))
}

/* 新 Agent 默认内置工具 JSON 值（表结构默认值与种子共用） */
export const DEFAULT_AGENT_TOOLS_JSON = serializeAgentTools(DEFAULT_AGENT_TOOLS)

/* Agent 配置 */
export interface AgentDTO {
  /* 主键 */
  id: number
  /* 名称 */
  name: string
  /* 描述 */
  description: string
  /* 预设标识 id（图标 + 颜色） */
  avatar: string
  /* 系统指令 */
  systemPrompt: string
  /* 选用的技能 id 列表 */
  skillIds: string[]
  /* 选用的 MCP 服务 id 列表 */
  mcpIds: number[]
  /* 关联的知识库 id 列表 */
  kbIds: number[]
  /* 内置工具分类开关 */
  tools: AgentToolSwitches
  /* 是否默认内置 Agent（禁止删除） */
  builtin: boolean
  /* 绑定该 Agent 的会话数（列表展示用，可选） */
  sessionCount: number
  /* 创建时间（ISO） */
  addTime: string
  /* 更新时间（ISO） */
  updateTime: string
}

/* 保存 Agent 入参：缺省字段沿用已存记录 */
export interface AgentSaveInput {
  /* 主键（空表示新建） */
  id?: number
  /* 名称 */
  name?: string
  /* 描述 */
  description?: string
  /* 预设标识 id */
  avatar?: string
  /* 系统指令 */
  systemPrompt?: string
  /* 技能 id 列表 */
  skillIds?: string[]
  /* MCP id 列表 */
  mcpIds?: number[]
  /* 知识库 id 列表 */
  kbIds?: number[]
  /* 内置工具分类开关 */
  tools?: Partial<AgentToolSwitches>
}
