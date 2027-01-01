/*
 * 会话观测请求体清理 Worker：异步执行逐条清理 llm_data.request 与 VACUUM，避免阻塞主进程。
 *
 * @author xuxueli 2027-01-01
 */

import { workerData } from 'node:worker_threads'
import Database from 'better-sqlite3'

interface EventCleanupWorkerData {
  dbFile: string
}

const { dbFile } = workerData as EventCleanupWorkerData
const db = new Database(dbFile)

try {
  /* 主进程可能正在读写，等待短暂锁占用而不是立即失败 */
  db.pragma('busy_timeout = 5000')
  const now = new Date().toISOString()
  const rows = db
    .prepare(
      `SELECT id, llm_data FROM desk_message_event
       WHERE event_type = 'model' AND llm_data NOT LIKE '%"request":""%'`
    )
    .all() as Array<{ id: number; llm_data: string }>

  const update = db.prepare('UPDATE desk_message_event SET llm_data = ?, update_time = ? WHERE id = ?')
  /* 逐条清理请求体，保留响应与工具结果，保证历史可重建 */
  for (const row of rows) {
    let llm: Record<string, unknown>
    try {
      llm = JSON.parse(row.llm_data) as Record<string, unknown>
    } catch {
      continue
    }
    if (!llm?.request) {
      continue
    }
    update.run(JSON.stringify({ ...llm, request: '' }), now, row.id)
  }

  /* 清理后回收空闲页；即使无数据行也压缩历史空闲页 */
  db.exec('VACUUM')
} finally {
  db.close()
}
