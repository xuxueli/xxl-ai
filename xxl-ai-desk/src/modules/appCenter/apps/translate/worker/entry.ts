/*
 * 翻译 Worker 入口：承接单轮流式翻译与中止，不访问数据库。
 * @author xuxueli 2026-12-19
 */

import type { TranslateWorkerMessage, TranslateWorkerRequest } from '../shared'
import { abortTranslateLoop, runTranslateLoop } from './loop'

/* 主进程通信端口 */
const port = process.parentPort

/* 回传消息 */
function post(message: TranslateWorkerMessage): void {
  port.postMessage(message)
}

/* 请求分发 */
async function handle(request: TranslateWorkerRequest): Promise<void> {
  if (request.type === 'abort') {
    abortTranslateLoop(request.requestId)
    return
  }
  if (request.type === 'shutdown') {
    process.exit(0)
  }
  const { input } = request
  try {
    const result = await runTranslateLoop(input, (text) => {
      post({ type: 'delta', requestId: input.requestId, text })
    })
    if (result.aborted) {
      post({
        type: 'aborted',
        requestId: input.requestId,
        content: result.content
      })
    } else {
      post({ type: 'done', requestId: input.requestId, content: result.content })
    }
  } catch (error) {
    post({
      type: 'error',
      requestId: input.requestId,
      message: (error as Error).message || '翻译失败'
    })
  }
}

/* 接收主进程请求 */
port.on('message', (event) => {
  void handle(event.data as TranslateWorkerRequest)
})
