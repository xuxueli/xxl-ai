/**
 * 会话事件 → 步骤模型 / 渲染片段
 *   - 唯一执行模型是 Step[]：步骤 = 一次模型请求 + 其触发的工具；
 *   - StepItem 承载思考 / 回答 / 工具 / 提示 / 错误；
 *   - 聊天时间线再把 StepItem 适配为 MessagePart[]，并按 chatVisible 过滤提示/错误。
 */

import { SESSION_EVENT_TYPE } from '@/modules/business/session/types'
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

/** 完整响应 → 正文：只取 text 内容块 */
function responseText(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  const parsed = parseObject(value)
  const blocks = parsed?.content
  if (!Array.isArray(blocks)) return ''
  return blocks
    .filter((block) => (block as { type?: string })?.type === 'text')
    .map((block) => String((block as { text?: unknown }).text ?? ''))
    .join('')
}

/** 工具来源：优先事件字段，旧数据按工具名推断 */
function resolveToolSource(value: unknown, toolName: string): ToolSource {
  if (value === 'mcp') return 'mcp'
  if (value === 'builtin') return 'builtin'
  return toolName.includes('__') ? 'mcp' : 'builtin'
}

/** 追加思考片段：同一模型事件内连续增量合并，不同事件各自成段（与落库 model 事件 1:1） */
function appendThinking(parts: MessagePart[], text: string, eventId?: number) {
  if (!text) return
  const last = parts[parts.length - 1]
  if (last && last.type === 'thinking' && last.eventId === eventId) {
    last.text += text
    return
  }
  parts.push({ type: 'thinking', text, eventId })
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
    if (event.eventType === SESSION_EVENT_TYPE.MODEL) {
      const step = ensureStep(event.stepNo)
      step.status = stepStatus(event.status)
      step.startedAt = toTimestamp(event.startedAt) || step.startedAt
      step.endedAt = toTimestamp(event.endedAt)
      step.durationMs = event.durationMs
      const llm = parseObject(event.llmData)
      const reasoning = typeof llm?.reasoning === 'string' ? llm.reasoning : ''
      if (reasoning) {
        pushItem(step, {
          kind: 'thinking',
          eventId: event.id,
          status: step.status,
          result: reasoning,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          durationMs: step.durationMs
        })
      }
      const response = responseText(llm?.response)
      if (response) {
        const list = answers.get(step.stepNo) ?? []
        list.push(response)
        answers.set(step.stepNo, list)
      }
      continue
    }

    if (event.eventType === SESSION_EVENT_TYPE.TOOL) {
      const data = parseObject(event.toolData)
      if (!data) continue
      const step = ensureStep(event.stepNo)
      const toolName = String(data.name ?? 'tool')
      const source = resolveToolSource(data.source, toolName)
      const status = stepStatus(event.status)
      const item = pushItem(step, {
        kind: resolveToolStepKind(source, toolName),
        eventId: event.id,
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
    const kind = event.eventType === SESSION_EVENT_TYPE.ERROR
      ? 'error'
      : event.eventType === SESSION_EVENT_TYPE.RETRY
        ? 'retry'
        : 'notice'
    pushItem(step, {
      kind,
      eventId: event.id,
      status: stepStatus(event.status),
      result: kind === 'error' ? event.error ?? '' : event.notice ?? '',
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
 * Step[] → 聊天时间线片段：
 *   - 过程片段（思考 / 工具 / 提示 / 重试 / 错误）来自事件；
 *   - 最终正文只取 message.content，不把事件正文汇总进消息；
 *   - 事件片段在过程折叠时隐藏；提示 / 重试 / 错误按颜色区分，最终失败提示常驻正文。
 */
export function partsOfSteps(message: SessionMessage, steps: Step[]): MessagePart[] {
  const parts: MessagePart[] = []
  /* 最后一条事件正文由 message.content 提供，避免与最终正文重复 */
  let lastAnswerId = ''
  for (const step of steps) {
    for (const item of step.items) {
      if (item.kind === 'answer') lastAnswerId = item.id
    }
  }
  for (const step of steps) {
    for (const item of step.items) {
      if (!stepChatVisible(item.kind)) {
        continue
      }
      if (item.kind === 'thinking') {
        appendThinking(parts, item.result ?? '', item.eventId)
        continue
      }
      /* 事件正文属于执行过程：展开时展示，最终正文只取 message.content */
      if (item.kind === 'answer') {
        if (!item.result) continue
        /* 末条事件正文与最终正文同源时跳过，避免展开后重复展示；失败轮次的失败尝试正文需保留在过程里 */
        if (item.id === lastAnswerId && message.content && message.status !== 'error'
          && (message.status !== 'truncated' || message.content.endsWith(item.result))) {
          continue
        }
        parts.push({ type: 'answer', text: item.result, processOnly: true })
        continue
      }
      /* 运行提示 / 重试 / 错误：与 Desk 一致，作为过程正文以颜色区分，不单独成行 */
      if (item.kind === 'notice' || item.kind === 'retry' || item.kind === 'error') {
        /* 人工终止 / 传输中断：终态备注已作为最终正文或 error 字段落库，过程里不再重复展示 */
        if (item.kind === 'notice'
          && ((message.status === 'aborted' && item.result === message.content)
            || (message.status === 'truncated' && item.result === message.error))) {
          continue
        }
        if (item.result) {
          parts.push({
            type: 'answer',
            text: item.result,
            processOnly: true,
            error: item.kind === 'error',
            retry: item.kind === 'retry'
          })
        }
        continue
      }
      parts.push(toolPart(item))
    }
  }
  /* 最终正文：只使用消息自身内容，事件正文不参与拼接 */
  if (message.content) {
    parts.push({ type: 'answer', text: message.content })
  }
  /* 失败 / 截断提示：message.error 并入最终正文尾部，常驻展示；截断按普通文字、失败按错误色 */
  if (message.error && (message.status === 'error' || message.status === 'truncated')) {
    parts.push({ type: 'answer', text: message.error, error: message.status === 'error' })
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
