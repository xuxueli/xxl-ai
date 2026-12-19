/*
 * Bot Worker 入口：承接流式对话、一次补全与中止，不访问数据库。
 * @author xuxueli 2026-12-13
 */

import type { BotWorkerMessage, BotWorkerRequest } from '../shared/protocol'
import { abortChat, runChat } from './loop/chat'
import { runGenerate } from './generate'

/* 与主进程通信的端口 */
const port = process.parentPort

/* 回传消息 */
function post(message: BotWorkerMessage): void {
  port.postMessage(message)
}

/* 请求分发 */
async function handle(request: BotWorkerRequest): Promise<void> {
  if (request.type === 'abort') {
    abortChat(request.requestId)
    return
  }
  if (request.type === 'shutdown') {
    process.exit(0)
    return
  }
  if (request.type === 'chat') {
    const { input } = request
    try {
      const result = await runChat(input, (text) => {
        post({ type: 'delta', requestId: input.requestId, text })
      })
      if (result.aborted) {
        post({ type: 'aborted', requestId: input.requestId, content: result.content })
      } else {
        post({
          type: 'done',
          requestId: input.requestId,
          content: result.content,
          ...(result.toolCalls ? { toolCalls: result.toolCalls } : {})
        })
      }
    } catch (error) {
      post({
        type: 'error',
        requestId: input.requestId,
        message: (error as Error).message || '模型请求失败'
      })
    }
    return
  }
  const { input } = request
  try {
    const content = await runGenerate(input)
    post({ type: 'done', requestId: input.requestId, content })
  } catch (error) {
    post({
      type: 'error',
      requestId: input.requestId,
      message: (error as Error).message || '模型请求失败'
    })
  }
}

/* 接收主进程请求 */
port.on('message', (event) => {
  void handle(event.data as BotWorkerRequest)
})
