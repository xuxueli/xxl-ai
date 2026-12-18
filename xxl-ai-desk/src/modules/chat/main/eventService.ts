/*
 * 会话事件生命周期：清理仅用于观测的请求体。
 *   - llm_data.response / tool_data 是历史重建来源，永久保留；
 *   - 仅清理 llm_data.request，降低长期存储体积。
 * @author xuxueli 2026-12-06
 */

import { and, eq, lt, sql } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { messageEventTable } from '@modules/chat/main/schema'

/* 请求体保留天数 */
const REQUEST_PAYLOAD_RETENTION_DAYS = 7

/* 安全解析 JSON */
function parseJson<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

type EventRow = typeof messageEventTable.$inferSelect

/* 清空指定模型事件的请求体，保留响应与工具结果 */
function clearRequestPayloads(rows: EventRow[]): void {
  const db = getDb()
  const now = new Date().toISOString()
  for (const row of rows) {
    const llm = parseJson<Record<string, unknown>>(row.llmData)
    if (!llm?.request) {
      continue
    }
    db.update(messageEventTable)
      .set({
        llmData: JSON.stringify({ ...llm, request: '' }),
        updateTime: now
      })
      .where(eq(messageEventTable.id, row.id))
      .run()
  }
}

/* 清理过期模型请求体：响应与工具结果必须保留，保证历史可重建 */
export function purgeExpiredEventPayloads(): void {
  const cutoff = new Date(
    Date.now() - REQUEST_PAYLOAD_RETENTION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString()
  const rows = getDb()
    .select()
    .from(messageEventTable)
    .where(and(eq(messageEventTable.eventType, 'model'), lt(messageEventTable.addTime, cutoff)))
    .all()
  clearRequestPayloads(rows)
}

/* 关闭开发者模式时清空历史请求体，避免观测数据继续占用存储 */
export function clearAllEventRequests(): void {
  /* 只取仍含非空请求体的行，清理后再次启动不再读取大字段 */
  const rows = getDb()
    .select()
    .from(messageEventTable)
    .where(
      and(
        eq(messageEventTable.eventType, 'model'),
        sql`${messageEventTable.llmData} NOT LIKE '%"request":""%'`
      )
    )
    .all()
  clearRequestPayloads(rows)
}
