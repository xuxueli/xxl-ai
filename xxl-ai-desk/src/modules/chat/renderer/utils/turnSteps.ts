/*
 * 轮次 → 步骤：把落库的消息事件统一构建为 Step[]。
 *   - 步骤 = 一次模型请求 + 它触发的工具执行；
 *   - 思考 / 回答 / 工具 / 提示 / 错误是步骤内事件；
 *   - 模型请求信息是步骤的 telemetry。
 * @author xuxueli 2026-12-05
 */

import { resolveToolStepKind } from '@modules/chat/shared'
import { resolveToolLabel } from '@modules/chat/renderer/config/stepView'
import type {
  Step,
  StepItem,
  StepKind,
  StepStatus,
  StepTelemetry,
  StoredMessage,
  StoredMessageEvent
} from '@modules/chat/shared'

/* 模型请求数据 */
interface LlmData {
  providerId?: number
  modelId?: string
  httpStatus?: number
  request?: string
  response?: string
  reasoning?: string
  contextWindow?: number
  contextBreakdown?: unknown
}

/* 工具事件数据 */
interface ToolData {
  toolName?: string
  toolSource?: string
  toolLabel?: string
  args?: unknown
  result?: string
  isError?: boolean
  details?: unknown
}

/* 安全解析 JSON */
function parseJson<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

/* Pi 原始响应 → 正文：只取 text 内容块 */
function responseText(value: string | undefined): string {
  if (!value) {
    return ''
  }
  const raw = parseJson<{ content?: Array<{ type?: string; text?: string }> }>(value)
  if (!Array.isArray(raw?.content)) {
    return ''
  }
  return raw.content
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('')
}

/* ISO 时间 → 毫秒 */
function toTimestamp(value: string | undefined): number {
  if (!value) {
    return 0
  }
  const time = Date.parse(value)
  return Number.isNaN(time) ? 0 : time
}

/* 事件状态 → 步骤状态 */
function stepStatus(status: string): StepStatus {
  return status === 'success' ||
    status === 'error' ||
    status === 'aborted' ||
    status === 'skipped' ||
    status === 'denied'
    ? status
    : 'running'
}

/* 工具事件的步骤类型 */
function toolStepKind(tool: ToolData): StepKind {
  const source = tool.toolSource === 'mcp' ? 'mcp' : tool.toolSource === 'builtin' ? 'builtin' : undefined
  return resolveToolStepKind(source, tool.toolName ?? '')
}

/* 模型请求 → telemetry */
function telemetryOf(event: { llmData: string; tokenData: string }): StepTelemetry | undefined {
  const llm = parseJson<LlmData>(event.llmData)
  if (!llm) {
    return undefined
  }
  const tokens = parseJson<Record<string, unknown>>(event.tokenData)
  return {
    providerId: llm.providerId,
    modelId: llm.modelId,
    httpStatus: llm.httpStatus,
    request: llm.request,
    response: llm.response,
    contextWindow: llm.contextWindow,
    contextBreakdown: llm.contextBreakdown,
    tokens: tokens && Object.keys(tokens).length > 0 ? tokens : undefined
  }
}

/* 构建一条助手消息的步骤 */
export function buildMessageSteps(message: StoredMessage, events: StoredMessageEvent[]): Step[] {
  const turnId = message.parentMessageId || message.id
  const steps = new Map<number, Step>()

  /* 取得或创建步骤：优先使用事件 stepNo，缺失时接在已有步骤之后 */
  const ensureStep = (rawNo: number): Step => {
    const stepNo = rawNo > 0 ? rawNo : Math.max(...[...steps.keys(), 0]) + 1
    const existing = steps.get(stepNo)
    if (existing) {
      return existing
    }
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

  /* 追加步骤内事件 */
  const pushItem = (step: Step, item: Omit<StepItem, 'id'>): StepItem => {
    const next: StepItem = { id: `${step.id}:${step.items.length}`, ...item }
    step.items.push(next)
    return next
  }

  for (const event of events) {
    if (event.eventType === 'model') {
      const step = ensureStep(event.stepNo)
      step.status = stepStatus(event.status)
      step.startedAt = toTimestamp(event.startedAt)
      step.endedAt = toTimestamp(event.endedAt)
      step.durationMs = event.durationMs
      step.telemetry = telemetryOf(event)
      /* 模型事件：reasoning 存思考，response 为 Pi 原始响应 */
      const llm = parseJson<LlmData>(event.llmData)
      if (llm?.reasoning) {
        pushItem(step, {
          kind: 'thinking',
          status: step.status,
          result: llm.reasoning,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          durationMs: step.durationMs
        })
      }
      const response = responseText(llm?.response)
      if (response) {
        pushItem(step, {
          kind: 'answer',
          status: step.status,
          result: response,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          durationMs: step.durationMs
        })
      }
      continue
    }

    if (event.eventType === 'tool') {
      const tool = parseJson<ToolData>(event.toolData)
      if (!tool) {
        continue
      }
      const step = ensureStep(event.stepNo)
      const patch = {
        kind: toolStepKind(tool),
        status: (tool.isError ? 'error' : stepStatus(event.status)) as StepStatus,
        toolName: tool.toolName,
        toolLabel: resolveToolLabel(tool.toolLabel, tool.details),
        source: (tool.toolSource === 'mcp' ? 'mcp' : tool.toolSource === 'builtin' ? 'builtin' : undefined) as
          | 'builtin'
          | 'mcp'
          | undefined,
        result: tool.result,
        details: tool.details,
        durationMs: event.durationMs,
        endedAt: toTimestamp(event.endedAt)
      }
      pushItem(step, {
        ...patch,
        args: tool.args,
        startedAt: toTimestamp(event.startedAt)
      })
      if (patch.status === 'error') {
        step.status = 'error'
      }
      continue
    }

    /* 运行提示 / 重试 / 错误 */
    const step = ensureStep(event.stepNo)
    pushItem(step, {
      kind:
        event.eventType === 'error'
          ? 'error'
          : event.eventType === 'retry'
            ? 'retry'
            : 'notice',
      status: stepStatus(event.status),
      result: event.eventType === 'error' ? event.error : event.notice,
      startedAt: toTimestamp(event.startedAt),
      endedAt: toTimestamp(event.endedAt),
      durationMs: event.durationMs
    })
  }

  /* 无事件（失败轮次等）：助手最终正文兜底为一个回答步骤 */
  if (steps.size === 0 && message.content) {
    const step = ensureStep(1)
    step.status = stepStatus(message.status)
    step.startedAt = toTimestamp(message.addTime)
    step.endedAt = toTimestamp(message.updateTime)
    pushItem(step, {
      kind: 'answer',
      status: step.status,
      result: message.content,
      startedAt: step.startedAt,
      endedAt: step.endedAt
    })
  }

  return [...steps.values()].sort((a, b) => a.stepNo - b.stepNo)
}
