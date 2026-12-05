/*
 * 会话事件生命周期：清理仅用于观测的请求体。
 *   - llm_data.response / tool_data 是历史重建来源，永久保留；
 *   - 仅清理 llm_data.request，降低长期存储体积。
 * @author xuxueli 2026-12-06
 */

import { and, eq, lt } from 'drizzle-orm'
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

/* 清理过期模型请求体：响应与工具结果必须保留，保证历史可重建 */
export function purgeExpiredEventPayloads(): void {
  const cutoff = new Date(
    Date.now() - REQUEST_PAYLOAD_RETENTION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString()
  const db = getDb()
  const rows = db
    .select()
    .from(messageEventTable)
    .where(and(eq(messageEventTable.eventType, 'model'), lt(messageEventTable.addTime, cutoff)))
    .all()
  for (const row of rows) {
    const llm = parseJson<Record<string, unknown>>(row.llmData)
    if (!llm?.request) {
      continue
    }
    db.update(messageEventTable)
      .set({
        llmData: JSON.stringify({ ...llm, request: '' }),
        updateTime: new Date().toISOString()
      })
      .where(eq(messageEventTable.id, row.id))
      .run()
  }
}
