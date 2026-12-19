/*
 * 翻译独立 Loop：单轮流式模型调用，支持中止与轻量重试；仅复用 Harness 模型适配，运行进程与 Loop 保持独立。
 * @author xuxueli 2026-12-19
 */

import type { Message } from '@earendil-works/pi-ai'
import { resolveModel } from '@modules/harness/worker'
import type { TranslateWorkerInput } from '../shared'

/* 最大尝试次数与重试间隔 */
const MAX_ATTEMPTS = 2
const RETRY_DELAY_MS = 800

/* 进行中的请求中止控制器 */
const controllers = new Map<string, AbortController>()

/* 空重试间隔 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* 提取助手文本 */
function textOf(message: Message): string {
  if (typeof message.content === 'string') {
    return message.content
  }
  return message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
}

/* 中止指定翻译请求 */
export function abortTranslateLoop(requestId: string): void {
  controllers.get(requestId)?.abort()
}

/* 执行一次流式翻译 */
export async function runTranslateLoop(
  input: TranslateWorkerInput,
  onDelta: (text: string) => void
): Promise<{ content: string; aborted: boolean }> {
  const controller = new AbortController()
  controllers.set(input.requestId, controller)
  try {
    let lastError = ''
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      if (controller.signal.aborted) {
        return { content: '', aborted: true }
      }
      try {
        const { models, model } = await resolveModel(
          input.provider,
          input.modelId,
          input.language
        )
        const stream = models.streamSimple(
          model,
          {
            systemPrompt: input.systemPrompt,
            messages: [
              {
                role: 'user',
                content: input.userText,
                timestamp: Date.now()
              }
            ]
          },
          {
            temperature: input.temperature,
            maxTokens: input.maxTokens,
            timeoutMs: input.timeoutMs,
            signal: controller.signal
          }
        )
        let content = ''
        for await (const event of stream) {
          if (controller.signal.aborted) {
            return { content, aborted: true }
          }
          if (event.type === 'text_delta') {
            content += event.delta
            onDelta(event.delta)
          } else if (event.type === 'done') {
            const finalText = textOf(event.message)
            /* 个别供应商只在 done 中返回完整文本：补齐剩余部分 */
            if (finalText && finalText.startsWith(content) && finalText.length > content.length) {
              const rest = finalText.slice(content.length)
              content = finalText
              onDelta(rest)
            }
            return { content: content || finalText, aborted: false }
          } else if (event.type === 'error') {
            throw new Error(event.error.errorMessage || '模型返回错误')
          }
        }
        return { content, aborted: false }
      } catch (error) {
        lastError = (error as Error).message || '模型请求失败'
        if (controller.signal.aborted) {
          return { content: '', aborted: true }
        }
        if (attempt < MAX_ATTEMPTS) {
          await sleep(RETRY_DELAY_MS)
        }
      }
    }
    throw new Error(lastError)
  } finally {
    controllers.delete(input.requestId)
  }
}
