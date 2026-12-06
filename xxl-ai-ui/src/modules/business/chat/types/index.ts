/**
 * 对话模块 类型定义（公开对话页）
 * 会话/消息/事件数据模型见 session 模块类型；此处补充执行过程（思考/工具/正文/提示）渲染类型与工作区文件类型。
 */

import type { SessionAttachment } from '@/modules/business/session/types'

/** 工作区文件树节点 */
export interface WorkspaceFileEntry {
  /** 名称 */
  name: string
  /** 工作区相对路径 */
  path: string
  /** 是否目录 */
  isDir: boolean
  /** 字节数（目录为 0） */
  size: number
  /** 分类 */
  kind: string
}

/** 工作区文本文件内容 */
export interface WorkspaceFileContent {
  /** 文件名 */
  name: string
  /** 工作区相对路径 */
  path: string
  /** 字节数 */
  size: number
  /** 文本内容（二进制为空） */
  content: string
  /** 是否超限截断 */
  truncated: boolean
  /** 是否二进制 */
  binary: boolean
}

import type { Step, ToolSource } from './step'

export type { Step, StepItem, StepKind, StepStatus, ToolSource, ToolStepKind } from './step'

/** Agent 基础信息（公开，免登录对话页展示） */
export interface AgentChatInfo {
  id: number
  name: string
  intro?: string
  status: number
  publishStatus: number
  [key: string]: unknown
}

/** 工具调用状态：执行中 / 成功 / 失败 */
export type ToolCallStatus = 'running' | 'success' | 'error'

/** 工具调用状态（入参/结果均为展示文本，已按后端上限截断） */
export interface ToolCallState {
  /** 调用标识（开始/结束事件关联） */
  id: string
  /** 工具名称（MCP 工具为「服务名__工具名」） */
  name: string
  /** 工具来源：内置工具（含技能）/ MCP 工具 */
  source?: ToolSource
  /** 工具展示名（MCP 为「服务名 · 工具名」，可空） */
  label?: string
  /** 调用状态 */
  status: ToolCallStatus
  /** 调用入参（模型给出的 JSON 文本） */
  args?: string
  /** 工具返回文本 */
  result?: string
  /** 结构化详情（结果为 JSON 对象/数组时保留） */
  details?: string
  /** 工具执行耗时（毫秒） */
  durationMs?: number
}

/** 助手消息的有序片段：思考 / 工具 / 正文 / 提示，按事件发生顺序记录 */
export type MessagePart =
  | { type: 'thinking'; text: string; eventId?: number }
  | { type: 'answer'; text: string; processOnly?: boolean }
  | { type: 'tool'; tool: ToolCallState }
  | { type: 'notice'; text: string; error?: boolean; retry?: boolean; scope?: 'process' | 'final'; eventId?: number }

/** 工具调用 SSE 事件负载（后端 tool 事件） */
export interface ToolCallPayload {
  id: string
  name: string
  source?: ToolSource
  status: ToolCallStatus
  label?: string
  args?: string
  result?: string
  details?: string
  durationMs?: number
}

/** 对话消息（渲染用）：在会话消息基础上补充执行过程、轮次时间与渲染状态 */
export interface ChatMessage {
  /** 主键 */
  id?: number
  /** 会话 ID */
  sessionId?: number
  /** 助手消息指向本轮用户消息；用户消息为 0 */
  parentMessageId?: number
  /** 角色：user-用户、assistant-助手 */
  role: 'user' | 'assistant'
  /** 消息状态 */
  status?: 'completed' | 'running' | 'success' | 'error' | 'aborted' | 'truncated'
  /** 用户输入 / 助手最终输出 */
  content: string
  /** 用户消息附件（助手消息为空） */
  attachments?: SessionAttachment[]
  /** 失败原因 */
  error?: string
  /** 执行过程片段（助手消息；用户消息为空） */
  parts: MessagePart[]
  /** 步骤模型（助手消息；由事件构建，供折叠/观测扩展） */
  steps?: Step[]
  /** 添加时间 */
  addTime?: string
  /** 更新时间（成功后作为轮次结束时间） */
  updateTime?: string
  /** 是否仍在生成中 */
  pending?: boolean
  /** 本轮终态是否为失败（历史失败态由 status 判断） */
  failed?: boolean
  /** 本轮开始时间戳（毫秒） */
  startedAt?: number
  /** 本轮结束时间戳（毫秒） */
  endedAt?: number
}
