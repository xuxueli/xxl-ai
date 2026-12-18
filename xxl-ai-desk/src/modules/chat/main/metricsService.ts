/*
 * 会话指标投影：按消息聚合执行事件，写入 desk_session.metrics_json / context_json。
 *   - 指标更新与事件终态更新由调用方放在同一事务；
 *   - 事务提交后由 sink 推送完整快照。
 * @author xuxueli 2026-12-05
 */

import { and, count, desc, eq, max } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { messageEventTable, messageTable, sessionTable } from '@modules/chat/main/schema'
import {
  EMPTY_SESSION_METRICS,
  parseSessionContext,
  parseSessionMetrics,
  serializeSessionContext,
  serializeSessionMetrics
} from '@modules/chat/shared'
import type { ContextBreakdown } from '@modules/common/shared/model'
import type { SessionContext, SessionMetrics, SessionMetricsEvent } from '@modules/chat/shared'

type Db = ReturnType<typeof getDb>
type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0]

/* 指标推送出口：由 IPC 组合根注入 */
let metricsSink: ((payload: SessionMetricsEvent) => void) | null = null

/* 注册指标推送 */
export function setSessionMetricsSink(sink: ((payload: SessionMetricsEvent) => void) | null): void {
  metricsSink = sink
}

/* 读取会话指标快照 */
export function sessionMetricsOfRow(row: typeof sessionTable.$inferSelect): {
  metrics: SessionMetrics
  context: SessionContext
} {
  return {
    metrics: parseSessionMetrics(row.metricsJson),
    context: parseSessionContext(row.contextJson)
  }
}

/* 推送会话指标快照 */
export function emitSessionMetrics(sessionId: number): void {
  if (!metricsSink || !sessionId) {
    return
  }
  const row = getDb().select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  if (!row) {
    return
  }
  const { metrics, context } = sessionMetricsOfRow(row)
  metricsSink({ sessionId, metrics, context })
}

/* 单条消息的事件聚合 */
interface EventAggregate {
  steps: number
  modelMs: number
  toolMs: number
  inputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
  totalTokens: number
}

/* 空聚合 */
function emptyAggregate(): EventAggregate {
  return {
    steps: 0,
    modelMs: 0,
    toolMs: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0
  }
}

/* 解析 token_data */
function tokensOf(value: string): {
  input: number
  cacheRead: number
  cacheWrite: number
  output: number
  reasoning: number
  total: number
} {
  try {
    const parsed = JSON.parse(value || '{}') as Record<string, unknown>
    const num = (key: string): number => {
      const next = Number(parsed[key])
      return Number.isFinite(next) && next > 0 ? next : 0
    }
    return {
      input: num('input'),
      cacheRead: num('cacheRead'),
      cacheWrite: num('cacheWrite'),
      output: num('output'),
      reasoning: num('reasoning'),
      total: num('total')
    }
  } catch {
    return { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total: 0 }
  }
}

/* 指标聚合所需的最小事件字段 */
type MetricEventRow = Pick<
  typeof messageEventTable.$inferSelect,
  'eventType' | 'status' | 'durationMs' | 'tokenData'
>

/* 聚合一组事件 */
function aggregateEvents(rows: MetricEventRow[]): EventAggregate {
  const result = emptyAggregate()
  for (const row of rows) {
    if (row.eventType === 'model') {
      result.modelMs += Number(row.durationMs) || 0
      if (row.status === 'success') {
        result.steps += 1
      }
      const tokens = tokensOf(row.tokenData)
      result.inputTokens += tokens.input
      result.cacheReadTokens += tokens.cacheRead
      result.cacheWriteTokens += tokens.cacheWrite
      result.outputTokens += tokens.output
      result.reasoningTokens += tokens.reasoning
      result.totalTokens += tokens.total || tokens.input + tokens.cacheRead + tokens.cacheWrite + tokens.output
    } else if (row.eventType === 'tool') {
      result.toolMs += Number(row.durationMs) || 0
    }
  }
  return result
}

/* 读取某条消息的事件聚合 */
export function aggregateMessageEvents(
  tx: DbTx,
  sessionId: number,
  messageId: number
): EventAggregate {
  const rows = tx
    .select({
      eventType: messageEventTable.eventType,
      status: messageEventTable.status,
      durationMs: messageEventTable.durationMs,
      tokenData: messageEventTable.tokenData
    })
    .from(messageEventTable)
    .where(
      and(eq(messageEventTable.sessionId, sessionId), eq(messageEventTable.messageId, messageId))
    )
    .all()
  return aggregateEvents(rows)
}

/* 读取会话最大 chat 事件 ID */
function maxChatEventId(tx: DbTx, sessionId: number): number {
  return (
    tx
      .select({ value: max(messageEventTable.id) })
      .from(messageEventTable)
      .where(eq(messageEventTable.sessionId, sessionId))
      .get()?.value ?? 0
  )
}

/* 用新旧聚合差值更新会话指标 */
export function applyMessageAggregateDelta(
  tx: DbTx,
  sessionId: number,
  before: EventAggregate,
  after: EventAggregate
): void {
  const row = tx.select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  if (!row) {
    return
  }
  const metrics = parseSessionMetrics(row.metricsJson)
  const next: SessionMetrics = {
    ...metrics,
    steps: Math.max(0, metrics.steps + after.steps - before.steps),
    modelMs: Math.max(0, metrics.modelMs + after.modelMs - before.modelMs),
    toolMs: Math.max(0, metrics.toolMs + after.toolMs - before.toolMs),
    inputTokens: Math.max(0, metrics.inputTokens + after.inputTokens - before.inputTokens),
    cacheReadTokens: Math.max(
      0,
      metrics.cacheReadTokens + after.cacheReadTokens - before.cacheReadTokens
    ),
    cacheWriteTokens: Math.max(
      0,
      metrics.cacheWriteTokens + after.cacheWriteTokens - before.cacheWriteTokens
    ),
    outputTokens: Math.max(0, metrics.outputTokens + after.outputTokens - before.outputTokens),
    reasoningTokens: Math.max(
      0,
      metrics.reasoningTokens + after.reasoningTokens - before.reasoningTokens
    ),
    totalTokens: Math.max(0, metrics.totalTokens + after.totalTokens - before.totalTokens),
    lastEventId: maxChatEventId(tx, sessionId)
  }
  tx.update(sessionTable)
    .set({ metricsJson: serializeSessionMetrics(next) })
    .where(eq(sessionTable.id, sessionId))
    .run()
}

/* 轮次 +1：用户消息插入时调用 */
export function increaseTurnCount(tx: DbTx, sessionId: number): void {
  const row = tx.select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  if (!row) {
    return
  }
  const metrics = parseSessionMetrics(row.metricsJson)
  const next: SessionMetrics = {
    ...metrics,
    turns: metrics.turns + 1
  }
  tx.update(sessionTable)
    .set({ metricsJson: serializeSessionMetrics(next) })
    .where(eq(sessionTable.id, sessionId))
    .run()
}

/* 写入上下文快照：usage 事件调用 */
export function saveSessionContextUsage(
  sessionId: number,
  used: number,
  window: number,
  breakdown: ContextBreakdown | null
): void {
  if (!sessionId) {
    return
  }
  const context: SessionContext = {
    used: Math.max(0, Number(used) || 0),
    window: Math.max(0, Number(window) || 0),
    breakdown
  }
  getDb()
    .update(sessionTable)
    .set({ contextJson: serializeSessionContext(context) })
    .where(eq(sessionTable.id, sessionId))
    .run()
  emitSessionMetrics(sessionId)
}

/* 全量重建会话指标：删除消息 / 启动修复 / 水位不一致时调用 */
export function rebuildSessionMetrics(sessionId: number): void {
  if (!sessionId) {
    return
  }
  const db = getDb()
  const row = db.select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  if (!row) {
    return
  }
  const turns =
    db
      .select({ value: count() })
      .from(messageTable)
      .where(
        and(
          eq(messageTable.sessionId, sessionId),
          eq(messageTable.role, 'user'),
          eq(messageTable.visible, 1)
        )
      )
      .get()?.value ?? 0
  /* 聚合只取指标列，不读取 llm_data / tool_data 大字段 */
  const events = db
    .select({
      id: messageEventTable.id,
      eventType: messageEventTable.eventType,
      status: messageEventTable.status,
      durationMs: messageEventTable.durationMs,
      tokenData: messageEventTable.tokenData
    })
    .from(messageEventTable)
    .where(eq(messageEventTable.sessionId, sessionId))
    .all()
  const aggregate = aggregateEvents(events)
  const metrics: SessionMetrics = {
    turns,
    steps: aggregate.steps,
    modelMs: aggregate.modelMs,
    toolMs: aggregate.toolMs,
    inputTokens: aggregate.inputTokens,
    cacheReadTokens: aggregate.cacheReadTokens,
    cacheWriteTokens: aggregate.cacheWriteTokens,
    outputTokens: aggregate.outputTokens,
    reasoningTokens: aggregate.reasoningTokens,
    totalTokens: aggregate.totalTokens,
    lastEventId: events.reduce((maxId, event) => Math.max(maxId, event.id), 0)
  }
  /* 上下文只取最近一次成功模型事件 */
  const latestModel = db
    .select({
      llmData: messageEventTable.llmData,
      tokenData: messageEventTable.tokenData
    })
    .from(messageEventTable)
    .where(
      and(
        eq(messageEventTable.sessionId, sessionId),
        eq(messageEventTable.eventType, 'model'),
        eq(messageEventTable.status, 'success')
      )
    )
    .orderBy(desc(messageEventTable.id))
    .limit(1)
    .get()
  const context = latestContextOf(latestModel, parseSessionContext(row.contextJson))
  db.update(sessionTable)
    .set({
      metricsJson: serializeSessionMetrics(metrics),
      contextJson: serializeSessionContext(context)
    })
    .where(eq(sessionTable.id, sessionId))
    .run()
  emitSessionMetrics(sessionId)
}

/* 最近一次成功模型事件的上下文 */
function latestContextOf(
  event: { llmData: string; tokenData: string } | undefined,
  fallback: SessionContext
): SessionContext {
  if (!event) {
    return fallback
  }
  const tokens = tokensOf(event.tokenData)
  let window = fallback.window
  let breakdown = fallback.breakdown
  try {
    const llm = JSON.parse(event.llmData || '{}') as {
      contextWindow?: unknown
      contextBreakdown?: ContextBreakdown
    }
    if (Number(llm.contextWindow) > 0) {
      window = Number(llm.contextWindow)
    }
    if (llm.contextBreakdown) {
      breakdown = llm.contextBreakdown
    }
  } catch {
    /* 非法 JSON 忽略 */
  }
  return {
    used: tokens.total || tokens.input + tokens.cacheRead + tokens.cacheWrite + tokens.output,
    window,
    breakdown
  }
}

/* 校验并修复会话指标：打开会话时调用 */
export function ensureSessionMetrics(sessionId: number): void {
  if (!sessionId) {
    return
  }
  const db = getDb()
  const row = db.select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  if (!row) {
    return
  }
  const metrics = parseSessionMetrics(row.metricsJson)
  const maxEventId =
    db
      .select({ value: max(messageEventTable.id) })
      .from(messageEventTable)
      .where(eq(messageEventTable.sessionId, sessionId))
      .get()?.value ?? 0
  const turns =
    db
      .select({ value: count() })
      .from(messageTable)
      .where(
        and(
          eq(messageTable.sessionId, sessionId),
          eq(messageTable.role, 'user'),
          eq(messageTable.visible, 1)
        )
      )
      .get()?.value ?? 0
  const stale =
    !row.metricsJson ||
    row.metricsJson === '{}' ||
    maxEventId > metrics.lastEventId ||
    turns !== metrics.turns
  if (stale) {
    rebuildSessionMetrics(sessionId)
  }
}


