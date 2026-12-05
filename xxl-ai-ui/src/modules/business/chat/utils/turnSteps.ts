/**
 * 会话事件 → 步骤模型 / 渲染片段
 *   - 唯一执行模型是 Step[]：步骤 = 一次模型请求 + 其触发的工具；
 *   - StepItem 承载思考 / 回答 / 工具 / 提示 / 错误；
 *   - 聊天时间线再把 StepItem 适配为 MessagePart[]，并按 chatVisible 过滤提示/错误。
 */

import { resolveToolStepKind, stepChatVisible } from '../config/stepView'
import type { MessagePart, ToolCallState } from '../types'
import type { Step, StepItem, StepStatus, ToolSource } from '../types/step'
import type { SessionEvent, SessionMessage } from '@/modules/business/session/types'

/** 事件/步骤状态归一化 */
function stepStatus(status: string | undefined): StepStatus {
  return status === 'success' || status === 'error' || status === 'aborted' ? status : 'running'
}

/** 工具事件 → 工具状态 */
function toolPartStatus(status: StepStatus): ToolCallState['status'] {
  if (status === 'success') return 'success'
  if (status === 'running') return 'running'
  return 'error'
}

/** 时间文本 → 毫秒（兼容 yyyy-MM-dd HH:mm:ss 与 ISO） */
function toTimestamp(value?: string): number {
  if (!value) return 0
  const direct = new Date(value).getTime()
  if (!Number.isNaN(direct)) return direct
  const fallback = new Date(value.replace(/-/g, '/').replace('T', ' ').replace(/\.\d+/, '')).getTime()
  return Number.isNaN(fallback) ? 0 : fallback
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

/** 工具来源：优先事件字段，旧数据按工具名推断 */
function resolveToolSource(value: unknown, toolName: string): ToolSource {
  if (value === 'mcp') return 'mcp'
  if (value === 'builtin') return 'builtin'
  return toolName.includes('__') ? 'mcp' : 'builtin'
}

/** 追加文本片段：与上一段同类型则合并，保持思考/正文连续 */
function appendText(parts: MessagePart[], type: 'thinking' | 'answer', text: string) {
  if (!text) return
  const last = parts[parts.length - 1]
  if (last && last.type === type) {
    last.text += text
    return
  }
  parts.push({ type, text })
}

/** StepItem → 工具渲染片段 */
function toolPart(item: StepItem): MessagePart {
  return {
    type: 'tool',
    tool: {
      id: item.toolCallId ?? item.id,
      name: item.toolName ?? 'tool',
      source: item.source,
      label: item.toolLabel,
      status: toolPartStatus(item.status),
      args: item.args,
      result: item.result,
      details: item.details,
      durationMs: item.durationMs
    }
  }
}

/**
 * 消息事件 → Step[]
 */
export function buildMessageSteps(message: SessionMessage, events?: SessionEvent[]): Step[] {
  const turnId = message.parentMessageId || message.id || 0
  const steps = new Map<number, Step>()
  const answers = new Map<number, string[]>()

  const ensureStep = (rawNo: number): Step => {
    const stepNo = rawNo > 0 ? rawNo : Math.max(...[...steps.keys(), 0]) + 1
    const existing = steps.get(stepNo)
    if (existing) return existing
    const step: Step = {
      id: `${turnId}:${stepNo}`,
      turnId,
      stepNo,
      status: 'running',
      startedAt: 0,
      items: []
    }
    steps.set(stepNo, step)
    return step
  }

  const pushItem = (step: Step, item: Omit<StepItem, 'id'>): StepItem => {
    const next: StepItem = { id: `${step.id}:${step.items.length}`, ...item }
    step.items.push(next)
    return next
  }

  for (const event of events ?? []) {
    if (event.eventType === 'model') {
      const step = ensureStep(event.stepNo)
      step.status = stepStatus(event.status)
      step.startedAt = toTimestamp(event.startedAt) || step.startedAt
      step.endedAt = toTimestamp(event.endedAt)
      step.durationMs = event.durationMs
      if (event.content) {
        pushItem(step, {
          kind: 'thinking',
          status: step.status,
          result: event.content,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          durationMs: step.durationMs
        })
      }
      const response = String(parseObject(event.llmData)?.response ?? '')
      if (response) {
        const list = answers.get(step.stepNo) ?? []
        list.push(response)
        answers.set(step.stepNo, list)
      }
      continue
    }

    if (event.eventType === 'tool') {
      const data = parseObject(event.toolData)
      if (!data) continue
      const step = ensureStep(event.stepNo)
      const toolName = String(data.name ?? 'tool')
      const source = resolveToolSource(data.source, toolName)
      const status = stepStatus(event.status)
      const item = pushItem(step, {
        kind: resolveToolStepKind(source, toolName),
        status,
        toolCallId: String(data.id ?? ''),
        toolName,
        toolLabel: data.label == null ? undefined : String(data.label),
        source,
        args: data.args == null ? undefined : String(data.args),
        result: data.result == null ? undefined : String(data.result),
        details: data.details == null ? undefined : String(data.details),
        startedAt: toTimestamp(event.startedAt),
        endedAt: toTimestamp(event.endedAt),
        durationMs: event.durationMs
      })
      if (status === 'error') {
        step.status = 'error'
      }
      continue
    }

    const step = ensureStep(event.stepNo)
    pushItem(step, {
      kind: event.eventType === 'error' ? 'error' : 'notice',
      status: stepStatus(event.status),
      result: event.content ?? '',
      startedAt: toTimestamp(event.startedAt),
      endedAt: toTimestamp(event.endedAt),
      durationMs: event.durationMs
    })
  }

  // 正文统一放到步骤内过程之后，避免工具调用排在正文之后导致正文被当作过程折叠
  for (const step of steps.values()) {
    const text = (answers.get(step.stepNo) ?? []).join('')
    if (text) {
      const item: StepItem = {
        id: `${step.id}:answer`,
        kind: 'answer',
        status: step.status,
        result: text,
        startedAt: step.startedAt,
        endedAt: step.endedAt,
        durationMs: step.durationMs
      }
      step.items.push(item)
    }
  }

  // 无事件（失败轮次等）：助手最终正文兜底为一个回答步骤
  if (steps.size === 0 && message.content) {
    const step = ensureStep(1)
    step.status = stepStatus(message.status)
    step.startedAt = toTimestamp(message.startedAt ?? message.addTime)
    step.endedAt = toTimestamp(message.endedAt ?? message.updateTime)
    step.items.push({
      id: `${step.id}:answer`,
      kind: 'answer',
      status: step.status,
      result: message.content,
      startedAt: step.startedAt,
      endedAt: step.endedAt
    })
  }

  return [...steps.values()].sort((a, b) => a.stepNo - b.stepNo)
}

/**
 * Step[] → 聊天时间线片段：notice/error 由 STEP_VIEWS.chatVisible 控制是否展示
 */
export function partsOfSteps(message: SessionMessage, steps: Step[]): MessagePart[] {
  const parts: MessagePart[] = []
  for (const step of steps) {
    for (const item of step.items) {
      if (!stepChatVisible(item.kind)) {
        continue
      }
      if (item.kind === 'thinking') {
        appendText(parts, 'thinking', item.result ?? '')
        continue
      }
      if (item.kind === 'answer') {
        appendText(parts, 'answer', item.result ?? '')
        continue
      }
      if (item.kind === 'notice' || item.kind === 'error') {
        if (item.result) {
          parts.push({ type: 'notice', text: item.result, error: item.kind === 'error' })
        }
        continue
      }
      parts.push(toolPart(item))
    }
  }
  // 兜底：事件缺失但消息正文存在
  if (parts.length === 0 && message.content) {
    appendText(parts, 'answer', message.content)
  }
  return parts
}

/**
 * 消息事件 → Step[] + MessagePart[]（一次构建，避免重复解析）
 */
export function buildMessageView(message: SessionMessage, events?: SessionEvent[]): {
  steps: Step[]
  parts: MessagePart[]
} {
  const steps = buildMessageSteps(message, events)
  return { steps, parts: partsOfSteps(message, steps) }
}

/** 兼容旧调用：只取渲染片段 */
export function buildMessageParts(message: SessionMessage, events?: SessionEvent[]): MessagePart[] {
  return buildMessageView(message, events).parts
}
