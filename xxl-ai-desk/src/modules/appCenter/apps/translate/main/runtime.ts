/*
 * 翻译 Worker 托管：懒启动独立 utilityProcess，转发流式增量并关联请求。
 * @author xuxueli 2026-12-19
 */

import { join } from 'path'
import { utilityProcess, type UtilityProcess } from 'electron'
import log from 'electron-log/main'
import type {
  TranslateWorkerInput,
  TranslateWorkerMessage,
  TranslateWorkerRequest
} from '../shared'

/* 请求结果 */
interface TranslateReplyResult {
  content: string
  aborted: boolean
}

/* 待结算请求 */
interface PendingTranslate {
  onDelta?: (text: string) => void
  resolve: (result: TranslateReplyResult) => void
  reject: (error: Error) => void
}

/* Worker 句柄与就绪状态 */
let worker: UtilityProcess | null = null
let workerReady: Promise<UtilityProcess> | null = null

/* requestId → 待结算请求 */
const pending = new Map<string, PendingTranslate>()

/* 启动（或复用）翻译 Worker */
function ensureWorker(): Promise<UtilityProcess> {
  if (worker && workerReady) {
    return workerReady
  }
  const proc = utilityProcess.fork(join(__dirname, 'appCenter/apps/translate/worker/entry.js'), [], {
    serviceName: 'xxl-ai-desk-translate'
  })
  worker = proc
  workerReady = new Promise<UtilityProcess>((resolve, reject) => {
    proc.once('spawn', () => resolve(proc))
    proc.once('exit', () => reject(new Error('翻译 Worker 启动失败')))
  })
  proc.on('message', (message) => {
    handleMessage(message as TranslateWorkerMessage)
  })
  proc.on('exit', (code) => {
    log.warn(`[translate] worker 退出（code=${code}）`)
    if (proc === worker) {
      worker = null
      workerReady = null
    }
    for (const [, reply] of pending) {
      reply.reject(new Error('翻译 Worker 异常退出'))
    }
    pending.clear()
  })
  return workerReady
}

/* Worker 消息分发 */
function handleMessage(message: TranslateWorkerMessage): void {
  const reply = pending.get(message.requestId)
  if (!reply) {
    return
  }
  if (message.type === 'delta') {
    reply.onDelta?.(message.text)
    return
  }
  pending.delete(message.requestId)
  if (message.type === 'done') {
    reply.resolve({ content: message.content, aborted: false })
  } else if (message.type === 'aborted') {
    reply.resolve({ content: message.content, aborted: true })
  } else {
    reply.reject(new Error(message.message))
  }
}

/* 发送请求 */
async function post(request: TranslateWorkerRequest): Promise<void> {
  const proc = await ensureWorker()
  proc.postMessage(request)
}

/* 执行一次流式翻译 */
export async function runTranslateWorker(
  input: TranslateWorkerInput,
  onDelta: (text: string) => void
): Promise<TranslateReplyResult> {
  const promise = new Promise<TranslateReplyResult>((resolve, reject) => {
    pending.set(input.requestId, { onDelta, resolve, reject })
  })
  try {
    await post({ type: 'translate', input })
  } catch (error) {
    pending.delete(input.requestId)
    throw error
  }
  return promise
}

/* 中止指定请求 */
export function abortTranslateRequest(requestId: string): void {
  if (!worker || !requestId) {
    return
  }
  worker.postMessage({ type: 'abort', requestId } satisfies TranslateWorkerRequest)
}

/* 退出清理 */
export function disposeTranslateRuntime(): void {
  for (const [, reply] of pending) {
    reply.reject(new Error('应用正在退出'))
  }
  pending.clear()
  const current = worker
  worker = null
  workerReady = null
  if (!current) {
    return
  }
  try {
    current.postMessage({ type: 'shutdown' } satisfies TranslateWorkerRequest)
  } catch {
    /* ignore */
  }
  setTimeout(() => {
    try {
      current.kill()
    } catch {
      /* ignore */
    }
  }, 1000)
}
