/**
 * 对话模块 类型定义（公开对话页）
 * 会话/消息/事件数据模型见 session 模块类型；此处补充执行过程（Message → Step → Event）与工作区文件类型。
 */

import type { SessionAttachment, SessionMessage, SessionMessageStatus } from '@/modules/business/session/types'
import type { Step, ToolSource } from './step'

export type { Step, StepItem } from './step'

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

/** 工具调用 SSE 事件负载（后端 tool 事件） */
export interface ToolCallPayload {
  id: string
  name: string
  source?: ToolSource
  /** 所属步骤号：后端按模型步骤归属事件 */
  stepNo?: number
  status: ToolCallStatus
  label?: string
  args?: string
  result?: string
  details?: string
  durationMs?: number
}

/** 对话消息（渲染用）：消息 = 最终正文 + 步骤模型 + 轮次时间与渲染状态 */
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
  status?: SessionMessageStatus
  /** 用户输入 / 助手最终输出 */
  content: string
  /** 用户消息附件（助手消息为空） */
  attachments?: SessionAttachment[]
  /** 失败原因 */
  error?: string
  /** 步骤模型（助手消息；唯一执行模型，渲染与会话轨迹共用） */
  steps: Step[]
  /** 添加时间 */
  addTime?: string
  /** 更新时间（成功后作为轮次结束时间） */
  updateTime?: string
  /** 是否仍在生成中 */
  pending?: boolean
  /** 本轮开始时间戳（毫秒） */
  startedAt?: number
  /** 本轮结束时间戳（毫秒） */
  endedAt?: number
  /** 已落库消息原始记录：展开会话过程时按需补载事件并重建步骤 */
  record?: SessionMessage
  /** 执行事件是否已加载（false 表示仅加载正文，展开时再异步补载） */
  processLoaded?: boolean
  /** 执行事件加载中 */
  processLoading?: boolean
}
