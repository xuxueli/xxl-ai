/*
 * 会话指标与上下文快照：主进程投影、渲染层展示共用。
 * @author xuxueli 2026-12-05
 */

import type { ContextBreakdown } from '@modules/common/shared/model'

/* 会话指标快照 */
export interface SessionMetrics {
  /* 真实用户轮次 */
  turns: number
  /* 已完成模型响应步数 */
  steps: number
  /* 模型请求耗时合计（毫秒） */
  modelMs: number
  /* 工具执行耗时合计（毫秒） */
  toolMs: number
  /* 未缓存输入 token */
  inputTokens: number
  /* 缓存读取 token */
  cacheReadTokens: number
  /* 缓存写入 token */
  cacheWriteTokens: number
  /* 输出 token */
  outputTokens: number
  /* 推理 token */
  reasoningTokens: number
  /* 累计消耗 token */
  totalTokens: number
  /* 指标已覆盖到的最后一个 chat 事件 ID */
  lastEventId: number
}

/* 会话上下文快照 */
export interface SessionContext {
  /* 最近一次模型响应的上下文占用 */
  used: number
  /* 上下文窗口；0 表示未知 */
  window: number
  /* 上下文分项估算 */
  breakdown: ContextBreakdown | null
}

/* 指标快照推送载荷 */
export interface SessionMetricsEvent {
  sessionId: number
  metrics: SessionMetrics
  context: SessionContext
}

/* 空指标 */
export const EMPTY_SESSION_METRICS: SessionMetrics = {
  turns: 0,
  steps: 0,
  modelMs: 0,
  toolMs: 0,
  inputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  totalTokens: 0,
  lastEventId: 0
}

/* 空上下文 */
export const EMPTY_SESSION_CONTEXT: SessionContext = {
  used: 0,
  window: 0,
  breakdown: null
}

/* 数值归一：非法值归零 */
function nonNegative(value: unknown): number {
  const next = Number(value)
  return Number.isFinite(next) && next > 0 ? Math.floor(next) : 0
}

/* 解析指标 JSON：非法或缺失一律返回空指标 */
export function parseSessionMetrics(value: string): SessionMetrics {
  if (!value) {
    return { ...EMPTY_SESSION_METRICS }
  }
  try {
    const parsed = JSON.parse(value) as Partial<SessionMetrics>
    return {
      turns: nonNegative(parsed.turns),
      steps: nonNegative(parsed.steps),
      modelMs: nonNegative(parsed.modelMs),
      toolMs: nonNegative(parsed.toolMs),
      inputTokens: nonNegative(parsed.inputTokens),
      cacheReadTokens: nonNegative(parsed.cacheReadTokens),
      cacheWriteTokens: nonNegative(parsed.cacheWriteTokens),
      outputTokens: nonNegative(parsed.outputTokens),
      reasoningTokens: nonNegative(parsed.reasoningTokens),
      totalTokens: nonNegative(parsed.totalTokens),
      lastEventId: nonNegative(parsed.lastEventId)
    }
  } catch {
    return { ...EMPTY_SESSION_METRICS }
  }
}

/* 解析上下文 JSON：非法或缺失一律返回空上下文 */
export function parseSessionContext(value: string): SessionContext {
  if (!value) {
    return { ...EMPTY_SESSION_CONTEXT }
  }
  try {
    const parsed = JSON.parse(value) as {
      used?: unknown
      window?: unknown
      breakdown?: Partial<ContextBreakdown> | null
    }
    const breakdown = parsed.breakdown
    return {
      used: nonNegative(parsed.used),
      window: nonNegative(parsed.window),
      breakdown:
        breakdown && typeof breakdown === 'object'
          ? {
              systemTokens: nonNegative(breakdown.systemTokens),
              toolTokens: nonNegative(breakdown.toolTokens),
              messageTokens: nonNegative(breakdown.messageTokens)
            }
          : null
    }
  } catch {
    return { ...EMPTY_SESSION_CONTEXT }
  }
}

/* 序列化指标 */
export function serializeSessionMetrics(metrics: SessionMetrics): string {
  return JSON.stringify(metrics)
}

/* 序列化上下文 */
export function serializeSessionContext(context: SessionContext): string {
  return JSON.stringify(context)
}
