/**
 * 会话事件 → 渲染片段
 * 按事件发生顺序把模型步骤、工具调用、提示还原为 MessagePart[]，供对话页与管理端抽屉共用。
 */

import type { MessagePart, ToolCallStatus, ToolCallState } from '../types'
import type { SessionEvent } from '@/modules/business/session/types'

/** 事件 → 工具状态 */
function toolStatus(status: SessionEvent['status']): ToolCallStatus {
  if (status === 'success') return 'success'
  if (status === 'running') return 'running'
  return 'error'
}

/** 安全解析 JSON 对象 */
function parseObject(value?: string): Record<string, unknown> | null {
  if (!value) return null
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** 追加文本片段：与上一段同类型则合并，保持思考/正文的连续展示 */
function appendText(parts: MessagePart[], type: 'thinking' | 'answer' | 'notice', text: string) {
  if (!text) return
  const last = parts[parts.length - 1]
  if (last && last.type === type) {
    last.text += text
    return
  }
  parts.push(type === 'answer' ? { type: 'answer', text } : { type, text })
}

/** 事件 → 工具片段 */
function toolPart(event: SessionEvent): MessagePart | null {
  const data = parseObject(event.toolData)
  if (!data) return null
  const tool: ToolCallState = {
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    label: data.label == null ? undefined : String(data.label),
    status: toolStatus(event.status),
    args: data.args == null ? undefined : String(data.args),
    result: data.result == null ? undefined : String(data.result),
    details: data.details == null ? undefined : String(data.details),
    durationMs: event.durationMs
  }
  return { type: 'tool', tool }
}

/**
 * 事件列表 → 有序渲染片段
 *
 * - model：content 为思考、llmData.response 为该步正文；
 * - tool：toolData 为工具调用；
 * - notice / error：content 为提示文本。
 */
export function buildMessageParts(events?: SessionEvent[]): MessagePart[] {
  const parts: MessagePart[] = []
  if (!events || events.length === 0) return parts
  // 模型步骤的正文统一汇总到过程明细之后：工具调用发生在同一模型步骤内部，
  // 事件按 id 排序时 tool 会排在该步骤的 model 之后，若按原位渲染正文会被当成过程内容折叠。
  const responseText: string[] = []
  const notices: string[] = []
  for (const event of events) {
    if (event.eventType === 'model') {
      appendText(parts, 'thinking', event.content ?? '')
      const llmData = parseObject(event.llmData)
      const response = String(llmData?.response ?? '')
      if (response) responseText.push(response)
      continue
    }
    if (event.eventType === 'tool') {
      const part = toolPart(event)
      if (part) parts.push(part)
      continue
    }
    if (event.content) notices.push(event.content)
  }
  appendText(parts, 'answer', responseText.join(''))
  for (const notice of notices) {
    appendText(parts, 'notice', notice)
  }
  return parts
}
