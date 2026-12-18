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
  StoredMessageEvent,
  ToolSource
} from '@modules/chat/shared'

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

/* 原始响应内容块 */
interface ResponsePart {
  type?: string
  text?: string
  thinking?: string
  redacted?: boolean
}

/* Pi 原始响应 → 内容块：非法或缺省时返回空数组 */
function responseContent(value: string | undefined): ResponsePart[] {
  if (!value) {
    return []
  }
  const raw = parseJson<{ content?: ResponsePart[] }>(value)
  return Array.isArray(raw?.content) ? raw.content : []
}

/* 内容块 → 正文：只取 text */
function responseText(parts: ResponsePart[]): string {
  return parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('')
}

/* 内容块 → 思考：只取未脱敏的 thinking */
function responseReasoning(parts: ResponsePart[]): string {
  return parts
    .filter((part) => part.type === 'thinking' && !part.redacted)
    .map((part) => part.thinking ?? '')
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

/* 工具来源：只接受已知值，历史 / 脏数据回落 undefined */
function toolSourceOf(value: string | undefined): ToolSource | undefined {
  return value === 'builtin' || value === 'mcp' || value === 'rag' ? value : undefined
}

/* 工具事件的步骤类型 */
function toolStepKind(tool: ToolData): StepKind {
  return resolveToolStepKind(toolSourceOf(tool.toolSource), tool.toolName ?? '', tool.args)
}

/* 模型请求 → telemetry */
function telemetryOf(llm: LlmData, tokenData: string): StepTelemetry {
  const tokens = parseJson<Record<string, unknown>>(tokenData)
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
      /* 模型事件：思考与正文统一从原始响应内容块派生 */
      const llm = parseJson<LlmData>(event.llmData)
      if (llm) {
        step.telemetry = telemetryOf(llm, event.tokenData)
      }
      const content = responseContent(llm?.response)
      const reasoning = responseReasoning(content)
      if (reasoning) {
        pushItem(step, {
          kind: 'thinking',
          status: step.status,
          result: reasoning,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          durationMs: step.durationMs
        })
      }
      const response = responseText(content)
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
      const startedAt = toTimestamp(event.startedAt)
      const endedAt = toTimestamp(event.endedAt)
      /* 工具事件可能先于模型事件到达补充快照：补齐合成步骤的时间 */
      if (!step.startedAt) {
        step.startedAt = startedAt
      }
      if (!step.endedAt) {
        step.endedAt = endedAt
      }
      const patch = {
        kind: toolStepKind(tool),
        status: (tool.isError ? 'error' : stepStatus(event.status)) as StepStatus,
        toolName: tool.toolName,
        toolLabel: resolveToolLabel(tool.toolLabel, tool.details),
        source: toolSourceOf(tool.toolSource),
        result: tool.result,
        details: tool.details,
        durationMs: event.durationMs,
        endedAt
      }
      pushItem(step, {
        ...patch,
        args: tool.args,
        startedAt
      })
      /* 工具失败或中止提升步骤状态；成功工具不改变模型步骤状态 */
      if (patch.status === 'error' || patch.status === 'aborted') {
        step.status = patch.status
      }
      continue
    }

    /* 运行提示 / 重试 / 错误：挂到事件步骤号，缺失时由 ensureStep 顺延 */
    const step = ensureStep(event.stepNo)
    const status = stepStatus(event.status)
    const startedAt = toTimestamp(event.startedAt)
    if (!step.startedAt) {
      step.startedAt = startedAt
    }
    if (!step.endedAt) {
      step.endedAt = toTimestamp(event.endedAt)
    }
    pushItem(step, {
      kind:
        event.eventType === 'error'
          ? 'error'
          : event.eventType === 'retry'
            ? 'retry'
            : 'notice',
      status,
      result: event.eventType === 'error' ? event.error : event.notice,
      startedAt,
      endedAt: toTimestamp(event.endedAt),
      durationMs: event.durationMs
    })
    /* 错误 / 中止是步骤终态，提示类事件不改变步骤状态 */
    if (status === 'error' || status === 'aborted') {
      step.status = status
    }
  }

  /* 步骤内事件按发生时间稳定排序；同时间保持构建顺序，避免依赖事件自增 id */
  for (const step of steps.values()) {
    step.items.sort((a, b) => a.startedAt - b.startedAt)
  }

  /* 无事件（失败轮次等）：助手最终正文兜底为一个回答步骤 */
  if (steps.size === 0 && message.content) {
    const step = ensureStep(1)
    step.status = stepStatus(message.status)
    step.startedAt = toTimestamp(message.startedAt)
    step.endedAt = toTimestamp(message.endedAt)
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
