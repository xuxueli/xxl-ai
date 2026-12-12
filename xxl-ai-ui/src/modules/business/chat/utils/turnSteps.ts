/**
 * 会话步骤构建：落库事件 → Step[]（唯一执行模型），实时 SSE 也写入同一 Step[] 结构。
 *   - 步骤 = 一次模型请求 + 它触发的工具执行；
 *   - 思考 / 回答 / 工具 / 提示 / 重试 / 错误是步骤内事件；
 *   - 最终正文只取最后一个模型步骤正文，实时与落库同一口径。
 */

import { SESSION_EVENT_TYPE } from '@/modules/business/session/types'
import { resolveToolStepKind } from '../config/stepView'
import { isToolKind } from '../types/step'
import { parseTimeValue } from './time'
import type { ChatMessage, ToolCallPayload } from '../types'
import type { Step, StepItem, StepStatus, StepTelemetry, ToolSource } from '../types/step'
import type { SessionEvent, SessionMessage } from '@/modules/business/session/types'

/** 事件/步骤状态归一化 */
function stepStatus(status?: string): StepStatus {
  return status === 'success' || status === 'error' || status === 'aborted' ? status : 'running'
}

/** 时间文本 → 毫秒（无法解析按 0 处理） */
function toTimestamp(value?: string): number {
  return parseTimeValue(value) ?? 0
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

/** 工具来源：由事件字段显式提供 */
function resolveToolSource(value: unknown): ToolSource {
  if (value === 'mcp' || value === 'rag') return value
  return 'builtin'
}

/** 模型事件 → 步骤技术信息（会话轨迹展示） */
function telemetryOf(event: SessionEvent): StepTelemetry | undefined {
  const llm = parseObject(event.llmData)
  const tokens = parseObject(event.tokenData)
  if (!llm && !tokens) return undefined
  return {
    modelId: typeof llm?.modelId === 'string' ? llm.modelId : undefined,
    httpStatus: typeof llm?.httpStatus === 'number' ? llm.httpStatus : undefined,
    request: typeof llm?.request === 'string' ? llm.request : undefined,
    response: typeof llm?.response === 'string' ? llm.response : undefined,
    contextWindow: typeof llm?.contextWindow === 'number' ? llm.contextWindow : undefined,
    contextBreakdown: llm?.contextBreakdown,
    tokens: tokens ?? undefined
  }
}

/** 步骤内展示顺序：知识库检索（模型请求前）优先，其余保持事件顺序 */
function stepItemOrder(item: StepItem): number {
  return item.kind === 'ragSearch' ? 0 : 1
}

/** 追加步骤内事件，返回新建事件（落库构建与实时流共用） */
function pushItem(step: Step, item: Omit<StepItem, 'id'>): StepItem {
  const next: StepItem = { id: `${step.id}:${step.items.length}`, ...item }
  step.items.push(next)
  return next
}

/**
 * 落库消息 + 事件 → Step[]（会话过程与会话轨迹共用）
 */
export function buildMessageSteps(message: SessionMessage, events?: SessionEvent[]): Step[] {
  const turnId = message.parentMessageId || message.id || 0
  const steps: Step[] = []
  const stepMap = new Map<number, Step>()
  /* 每个步骤的模型正文：用于标记最终正文来源 */
  const answers = new Map<number, StepItem>()
  let lastModelStepNo = 0

  const ensureStep = (rawNo: number): Step => {
    const stepNo = rawNo > 0 ? rawNo : Math.max(0, ...steps.map((step) => step.stepNo)) + 1
    const existing = stepMap.get(stepNo)
    if (existing) return existing
    const step: Step = {
      id: `${turnId}:${stepNo}`,
      turnId,
      stepNo,
      status: 'running',
      startedAt: 0,
      items: []
    }
    stepMap.set(stepNo, step)
    steps.push(step)
    return step
  }

  for (const event of events ?? []) {
    if (event.eventType === SESSION_EVENT_TYPE.MODEL) {
      const step = ensureStep(event.stepNo)
      step.status = stepStatus(event.status)
      step.startedAt = toTimestamp(event.startedAt) || step.startedAt
      step.endedAt = toTimestamp(event.endedAt) || step.endedAt
      step.durationMs = event.durationMs
      step.telemetry = telemetryOf(event)
      lastModelStepNo = Math.max(lastModelStepNo, step.stepNo)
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
        /* 按落库事件顺序追加：思考 → 本轮正文 → 本轮工具，与实时流一致 */
        const item = pushItem(step, {
          kind: 'answer',
          eventId: event.id,
          status: step.status,
          result: response,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          durationMs: step.durationMs
        })
        answers.set(step.stepNo, item)
      }
      continue
    }

    if (event.eventType === SESSION_EVENT_TYPE.TOOL) {
      const data = parseObject(event.toolData)
      if (!data) continue
      const step = ensureStep(event.stepNo)
      const toolName = String(data.name ?? 'tool')
      const source = resolveToolSource(data.source)
      const status = stepStatus(event.status)
      pushItem(step, {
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
        startedAt: toTimestamp(event.startedAt) || step.startedAt,
        endedAt: toTimestamp(event.endedAt) || undefined,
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
      startedAt: toTimestamp(event.startedAt) || step.startedAt,
      endedAt: toTimestamp(event.endedAt) || undefined,
      durationMs: event.durationMs,
      error: kind === 'error',
      retry: kind === 'retry'
    })
  }

  /*
   * 知识库检索发生在模型请求前，但模型事件先于检索事件落库；
   * 同一步骤内固定把检索排在最前，保证刷新前后顺序一致。
   */
  for (const step of steps) {
    step.items.sort((a, b) => stepItemOrder(a) - stepItemOrder(b))
  }

  /* 最终正文来源：成功 / 截断 / 失败（进程中断保留半截正文）取最后一个模型步骤的正文 */
  const hasFinalBody = message.status === 'success' || message.status === 'truncated' || message.status === 'error'
  if (hasFinalBody && message.content && lastModelStepNo > 0) {
    const finalItem = answers.get(lastModelStepNo)
    if (finalItem) finalItem.final = true
  }

  /* 无事件（失败轮次等）：助手最终正文兜底为一个回答步骤 */
  if (steps.length === 0 && message.content) {
    const step = ensureStep(1)
    step.status = stepStatus(message.status)
    step.startedAt = toTimestamp(message.startedAt ?? message.addTime)
    step.endedAt = toTimestamp(message.endedAt ?? message.updateTime) || undefined
    step.items.push({
      id: `${step.id}:answer`,
      kind: 'answer',
      status: step.status,
      result: message.content,
      startedAt: step.startedAt,
      endedAt: step.endedAt,
      final: true
    })
  }

  return steps.sort((a, b) => a.stepNo - b.stepNo)
}

// ---------------------- 实时流：SSE 事件写入同一 Step[] ----------------------

/** 实时事件负载：思考增量 / 提示文本 */
interface LiveTextPayload {
  eventId?: number
  stepNo?: number
  delta?: string
  text?: string
}

/** 解析实时事件负载 */
function parseLivePayload(data: string): LiveTextPayload | null {
  return parseObject(data) as LiveTextPayload | null
}

/** 步骤内是否已发生轮次分界工具（知识库检索发生在模型请求前，不作为轮次分界） */
function hasRoundTool(step: Step): boolean {
  return step.items.some((item) => isToolKind(item.kind) && item.kind !== 'ragSearch')
}

/** 最后一个步骤 */
function lastStep(turn: ChatMessage): Step | undefined {
  return turn.steps[turn.steps.length - 1]
}

/** 下一个步骤号 */
function nextStepNo(turn: ChatMessage): number {
  return Math.max(0, ...turn.steps.map((step) => step.stepNo)) + 1
}

/** 新建步骤：已有最终正文降级为过程，保证同一时刻只有一段最终正文 */
function createStep(turn: ChatMessage, stepNo: number): Step {
  demoteFinal(turn)
  turn.content = ''
  const step: Step = {
    id: `${turn.parentMessageId || turn.id || 0}:${stepNo}`,
    turnId: turn.parentMessageId || turn.id || 0,
    stepNo,
    status: 'running',
    startedAt: Date.now(),
    items: []
  }
  turn.steps.push(step)
  return step
}

/** 清除最终正文标记 */
function demoteFinal(turn: ChatMessage) {
  for (const step of turn.steps) {
    for (const item of step.items) {
      item.final = false
    }
  }
}

/** 标记某回答为最终正文，并将其它回答降级为过程 */
function markFinal(turn: ChatMessage, item: StepItem) {
  if (!item.final) {
    demoteFinal(turn)
    item.final = true
  }
  turn.content = item.result ?? ''
}

/**
 * 思考增量：按 model 事件（eventId）归并，事件切换即新起片段
 */
export function applyThinking(turn: ChatMessage, data: string) {
  const payload = parseLivePayload(data)
  const delta = payload?.delta ?? ''
  if (!delta) return
  const stepNo = payload?.stepNo ?? 0
  const eventId = payload?.eventId
  let step = stepNo > 0 ? turn.steps.find((item) => item.stepNo === stepNo) : undefined
  if (!step) {
    const last = lastStep(turn)
    /* 已有工具调用的步骤不再接收新的思考，说明已进入下一次模型请求 */
    step = last && !hasRoundTool(last) ? last : createStep(turn, stepNo > 0 ? stepNo : nextStepNo(turn))
  }
  const existing = step.items.find((item) => item.kind === 'thinking' && item.eventId === eventId)
  if (existing) {
    existing.result = (existing.result ?? '') + delta
    return
  }
  pushItem(step, {
    kind: 'thinking',
    eventId,
    status: 'running',
    result: delta,
    startedAt: Date.now()
  })
}

/**
 * 正文增量：工具调用之后的新正文进入新步骤，并作为当前最终正文
 */
export function appendContent(turn: ChatMessage, text: string) {
  if (!text) return
  let step = lastStep(turn)
  if (!step || hasRoundTool(step)) {
    step = createStep(turn, nextStepNo(turn))
  }
  let item = step.items.find((item) => item.kind === 'answer')
  if (!item) {
    item = pushItem(step, {
      kind: 'answer',
      status: 'running',
      result: '',
      startedAt: Date.now()
    })
  }
  item.result = (item.result ?? '') + text
  markFinal(turn, item)
}

/**
 * 工具调用事件：开始事件降级当前正文（工具前的模型输出属于过程），结束事件回填状态与耗时
 */
export function applyTool(turn: ChatMessage, data: string) {
  const payload = parseObject(data) as ToolCallPayload | null
  if (!payload?.id) return
  /* 开始 / 结束事件按 toolCallId 关联：结束事件可能晚于后续步骤，跨步骤定位 */
  const existing = turn.steps
    .flatMap((step) => step.items)
    .find((item) => item.toolCallId === payload.id)
  if (existing) {
    existing.status = payload.status
    if (payload.status !== 'running') {
      existing.endedAt = Date.now()
      existing.durationMs = payload.durationMs
    }
    if (payload.source !== undefined) existing.source = payload.source
    if (payload.label !== undefined) existing.toolLabel = payload.label
    if (payload.result !== undefined) existing.result = payload.result
    if (payload.details !== undefined) existing.details = payload.details
    return
  }
  /* 没有开始事件的结束事件直接忽略，避免产生重复工具片段 */
  if (payload.status !== 'running') return
  /* 优先按事件携带的步骤号归属：知识库检索在模型请求前发生，不能挂到上一步 */
  const step = payload.stepNo
    ? turn.steps.find((item) => item.stepNo === payload.stepNo) ?? createStep(turn, payload.stepNo)
    : lastStep(turn) ?? createStep(turn, nextStepNo(turn))
  /* 工具调用说明此前正文只是过程，不进入最终正文 */
  demoteFinal(turn)
  turn.content = ''
  pushItem(step, {
    kind: resolveToolStepKind(payload.source, payload.name),
    toolCallId: payload.id,
    toolName: payload.name,
    toolLabel: payload.label,
    source: payload.source,
    status: payload.status,
    args: payload.args,
    startedAt: Date.now()
  })
}

/**
 * 运行提示 / 重试提示：作为过程片段追加；重试说明上一条尝试的正文作废
 */
export function appendNotice(turn: ChatMessage, data: string, retry: boolean) {
  const payload = parseLivePayload(data)
  const text = payload?.text ?? ''
  if (!text) return
  if (retry) {
    demoteFinal(turn)
    turn.content = ''
  }
  const stepNo = payload?.stepNo ?? 0
  const step = (stepNo > 0 ? turn.steps.find((item) => item.stepNo === stepNo) : undefined)
    ?? lastStep(turn)
    ?? createStep(turn, stepNo > 0 ? stepNo : nextStepNo(turn))
  pushItem(step, {
    kind: retry ? 'retry' : 'notice',
    eventId: payload?.eventId,
    status: 'success',
    result: text,
    retry,
    startedAt: Date.now()
  })
}

/**
 * 重置实时步骤（刷新 / 切换会话后续传时，按结果流重放重建）
 */
export function resetLiveTurn(turn: ChatMessage) {
  turn.steps = []
  turn.content = ''
  turn.error = undefined
}
