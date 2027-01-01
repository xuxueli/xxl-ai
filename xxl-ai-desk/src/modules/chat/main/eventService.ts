/*
 * 会话观测请求体清理：关闭开发者模式或重启时按占用阈值异步清理并压缩数据库。
 *   - 仅清理 llm_data.request，保留 response / tool_data 以支持历史重建；
 *   - 清理与 VACUUM 在独立 Worker 线程执行，不阻塞主进程。
 * @author xuxueli 2027-01-01
 */

import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import log from 'electron-log/main'
import { getDbFile } from '@modules/common/main/config/paths'
import { isDatabaseSizeOverThreshold } from '@modules/common/main/db'
import { getSettings } from '@modules/settings/settings/main'

/* 清理触发阈值：开发者模式开启时数据库超过 100MB 才压缩清理 */
const CLEANUP_THRESHOLD_BYTES = 100 * 1024 * 1024

/* 清理任务串行执行，执行期间的重复触发合并为一次 */
let cleanupRunning = false
let cleanupPending = false

/* 启动清理 Worker：逐条清理请求体 + VACUUM，全程在独立线程执行不阻塞主进程 */
function startCleanupWorker(): void {
  cleanupRunning = true
  const worker = new Worker(join(__dirname, 'chat/eventCleanupWorker.js'), {
    workerData: { dbFile: getDbFile() }
  })
  /* 清理任务不阻止应用退出 */
  worker.unref()
  worker.once('error', (error: unknown) => {
    log.warn(`事件请求体清理失败: ${error instanceof Error ? error.message : String(error)}`)
  })
  worker.once('exit', (code) => {
    cleanupRunning = false
    if (code !== 0) {
      log.warn(`事件请求体清理 Worker 异常退出: code=${code}`)
    }
    if (cleanupPending) {
      cleanupPending = false
      startCleanupWorker()
    }
  })
}

/* 统一清理入口：关闭开发者模式直接执行；开发者模式开启时数据库超阈值才执行 */
export function cleanupEventRequests(): void {
  const developerMode = getSettings().developerMode
  if (developerMode && !isDatabaseSizeOverThreshold(CLEANUP_THRESHOLD_BYTES)) {
    return
  }
  if (cleanupRunning) {
    cleanupPending = true
    return
  }
  startCleanupWorker()
}
