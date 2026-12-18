/* 渲染进程 UI 类型 */

import type { MessageStatus, StoredMessage, ToolSource } from '@modules/chat/shared'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'

/* 工具调用状态（含入参、结果与耗时，供执行过程时间线渲染） */
export interface ToolCallState {
  /* 模型给出的工具调用 id（与 toolResult 关联） */
  id: string
  /* 工具名称 */
  name: string
  /* 工具来源：内置工具 / MCP 工具 */
  source?: ToolSource
  /* 工具展示名（MCP 为「服务名 · 工具标题」；历史消息由结构化结果回填） */
  toolLabel?: string
  /* 调用状态：执行中 / 成功 / 失败 */
  status: 'running' | 'done' | 'error'
  /* 调用入参（模型给出的参数） */
  args?: unknown
  /* 工具返回文本（供展开查看） */
  result?: string
  /* 结构化结果（工具 details，供展开查看） */
  details?: unknown
  /* 工具执行耗时（毫秒，来自运行时；历史消息可能缺省） */
  durationMs?: number
  /* 开始/结束时间戳（毫秒），用于展示耗时；历史消息缺省为 0 */
  startedAt: number
  endedAt?: number
}

/*
 * 助手消息的有序片段：思考 / 正文 / 工具调用。
 * processOnly 片段来自执行事件，只在过程展开时展示，不进入最终消息正文。
 */
export type MessagePart =
  | { type: 'thinking'; text: string }
  | { type: 'text'; text: string; error?: boolean; retry?: boolean; processOnly?: boolean }
  | { type: 'tool'; tool: ToolCallState }

/* 对话消息（UI 渲染用） */
export interface UiMessage {
  id: number
  role: 'user' | 'assistant' | 'system'
  /* 用户消息文本；助手消息为全部正文片段的拼接（供复制与列表预览） */
  content: string
  /* 助手消息的有序片段（用户消息为空） */
  parts: MessagePart[]
  /* 用户消息附件：上传到工作区的文件引用；助手消息为空数组 */
  attachments: WorkspaceFile[]
  /* 消息落库时间（ISO 字符串） */
  addTime: string
  /* 助手消息是否仍在生成中（展示光标与禁用操作） */
  pending?: boolean
  /* 助手消息本轮是否以错误结束（标记失败样式） */
  error?: boolean
  /* 落库后的轮次状态（成功 / 中止 / 失败 / 截断），流式消息为空 */
  status?: MessageStatus | ''
  /* 助手消息本轮开始时间戳（展示总耗时） */
  startedAt?: number
  /* 助手消息本轮结束时间戳 */
  endedAt?: number
  /* 已落库消息原始记录：展开会话过程时按需补载事件并重建步骤 */
  record?: StoredMessage
  /* 执行事件是否已加载（false 表示仅加载正文，展开时再异步补载） */
  processLoaded?: boolean
  /* 执行事件加载中 */
  processLoading?: boolean
}
