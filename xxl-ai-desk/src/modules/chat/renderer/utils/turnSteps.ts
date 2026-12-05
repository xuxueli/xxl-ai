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

/* 原始内容片段 */
interface RawPart {
  type?: string
  text?: string
  thinking?: string
  redacted?: boolean
  id?: string
  name?: string
  arguments?: unknown
}

/* 模型请求数据 */
interface LlmData {
  providerId?: number
  modelId?: string
  httpStatus?: number
  request?: string
  response?: string
  contextWindow?: number
  contextBreakdown?: unknown
}

/* 工具事件数据 */
interface ToolData {
  toolCallId?: string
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
  const toolItems = new Map<string, StepItem>()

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
      const llm = parseJson<{ response?: unknown }>(event.llmData)
      const raw =
        typeof llm?.response === 'string' ? parseJson<{ content?: RawPart[] }>(llm.response) : null
      for (const part of raw?.content ?? []) {
        if (part.type === 'thinking' && !part.redacted && part.thinking) {
          pushItem(step, {
            kind: 'thinking',
            status: step.status,
            result: part.thinking,
            startedAt: step.startedAt,
            endedAt: step.endedAt,
            durationMs: step.durationMs
          })
          continue
        }
        if (part.type === 'text' && part.text) {
          pushItem(step, {
            kind: 'answer',
            status: step.status,
            result: part.text,
            startedAt: step.startedAt,
            endedAt: step.endedAt,
            durationMs: step.durationMs
          })
          continue
        }
        if (part.type === 'toolCall') {
          const toolName = part.name ?? ''
          const item = pushItem(step, {
            kind: resolveToolStepKind(
              toolName.startsWith('mcp_') ? 'mcp' : 'builtin',
              toolName
            ),
            status: 'running',
            toolName,
            args: part.arguments,
            startedAt: step.startedAt
          })
          if (part.id) {
            toolItems.set(part.id, item)
          }
        }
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
      const target = tool.toolCallId ? toolItems.get(tool.toolCallId) : undefined
      if (target) {
        Object.assign(target, patch)
      } else {
        pushItem(step, {
          ...patch,
          args: tool.args,
          startedAt: toTimestamp(event.startedAt)
        })
      }
      if (patch.status === 'error') {
        step.status = 'error'
      }
      continue
    }

    /* 运行提示 / 错误 */
    const step = ensureStep(event.stepNo)
    pushItem(step, {
      kind: event.eventType === 'error' ? 'error' : 'notice',
      status: stepStatus(event.status),
      result: event.content || event.error,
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
