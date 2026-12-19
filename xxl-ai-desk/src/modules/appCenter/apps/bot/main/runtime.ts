/*
 * Bot Worker 托管：懒启动独立 utilityProcess，转发流式增量并关联请求。
 * @author xuxueli 2026-12-13
 */

import { randomUUID } from 'crypto'
import { join } from 'path'
import { utilityProcess, type UtilityProcess } from 'electron'
import log from 'electron-log/main'
import type {
  BotChatInput,
  BotGenerateInput,
  BotToolCall,
  BotWorkerMessage,
  BotWorkerRequest
} from '../shared/protocol'

/* 请求结果 */
interface ReplyResult {
  content: string
  aborted: boolean
  toolCalls?: BotToolCall[]
}

/* 待结算请求 */
interface PendingReply {
  onDelta?: (text: string) => void
  resolve: (result: ReplyResult) => void
  reject: (error: Error) => void
}

/* Worker 句柄与就绪状态 */
let worker: UtilityProcess | null = null
let workerReady: Promise<UtilityProcess> | null = null

/* requestId → 待结算 */
const pending = new Map<string, PendingReply>()

/* 启动（或复用）Bot Worker */
function ensureWorker(): Promise<UtilityProcess> {
  if (worker && workerReady) {
    return workerReady
  }
  const proc = utilityProcess.fork(join(__dirname, 'appCenter/apps/bot/worker/entry.js'), [], {
    serviceName: 'xxl-ai-desk-bot'
  })
  worker = proc
  workerReady = new Promise<UtilityProcess>((resolve, reject) => {
    proc.once('spawn', () => resolve(proc))
    proc.once('exit', () => reject(new Error('Bot Worker 启动失败')))
  })
  proc.on('message', (message) => {
    handleMessage(message as BotWorkerMessage)
  })
  proc.on('exit', (code) => {
    log.warn(`[bot] worker 退出（code=${code}）`)
    if (proc === worker) {
      worker = null
      workerReady = null
    }
    for (const [, reply] of pending) {
      reply.reject(new Error('Bot Worker 异常退出'))
    }
    pending.clear()
  })
  return workerReady
}

/* Worker 消息分发 */
function handleMessage(message: BotWorkerMessage): void {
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
    reply.resolve({
      content: message.content,
      aborted: false,
      ...(message.toolCalls ? { toolCalls: message.toolCalls } : {})
    })
  } else if (message.type === 'aborted') {
    reply.resolve({ content: message.content ?? '', aborted: true })
  } else {
    reply.reject(new Error(message.message))
  }
}

/* 发送请求 */
async function post(request: BotWorkerRequest): Promise<void> {
  const proc = await ensureWorker()
  proc.postMessage(request)
}

/* 流式对话 */
export async function runBotChat(
  input: Omit<BotChatInput, 'requestId'>,
  onDelta: (text: string) => void
): Promise<ReplyResult> {
  const requestId = randomUUID()
  const promise = new Promise<ReplyResult>((resolve, reject) => {
    pending.set(requestId, { onDelta, resolve, reject })
  })
  try {
    await post({ type: 'chat', input: { ...input, requestId } })
  } catch (error) {
    pending.delete(requestId)
    throw error
  }
  return promise
}

/* 一次补全 */
export async function runBotGenerate(
  input: Omit<BotGenerateInput, 'requestId'>
): Promise<string> {
  const requestId = randomUUID()
  const promise = new Promise<ReplyResult>((resolve, reject) => {
    pending.set(requestId, { resolve, reject })
  })
  try {
    await post({ type: 'generate', input: { ...input, requestId } })
  } catch (error) {
    pending.delete(requestId)
    throw error
  }
  const result = await promise
  return result.content
}

/* 中止指定请求 */
export async function abortBotRequest(requestId?: string): Promise<void> {
  if (!worker) {
    return
  }
  if (requestId) {
    worker.postMessage({ type: 'abort', requestId } satisfies BotWorkerRequest)
    return
  }
  for (const id of pending.keys()) {
    worker.postMessage({ type: 'abort', requestId: id } satisfies BotWorkerRequest)
  }
}

/* 退出清理 */
export function disposeBotRuntime(): void {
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
    current.postMessage({ type: 'shutdown' } satisfies BotWorkerRequest)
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
