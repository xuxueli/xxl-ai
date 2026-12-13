/*
 * Bot 流式对话 loop：无工具、支持中止与重试。
 * @author xuxueli 2026-12-13
 */

import type { AssistantMessage, Message } from '@earendil-works/pi-ai'
import type { BotChatInput } from '../../shared/protocol'
import { resolveModel } from '../model/invoke'

/* 单次请求超时 */
const REQUEST_TIMEOUT_MS = 120_000
/* 最大尝试次数 */
const MAX_ATTEMPTS = 3
/* 重试间隔 */
const RETRY_DELAY_MS = 3_000

/* 零用量占位：历史助手消息必须带完整 usage，否则 Pi 归一化会读取 undefined */
const EMPTY_USAGE = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
}

/* 历史消息 → Pi 消息；助手消息补齐 usage 等运行时字段 */
function toPiMessages(input: BotChatInput): Message[] {
  return input.messages.map((message) => {
    if (message.role === 'assistant') {
      return {
        role: 'assistant',
        content: [{ type: 'text', text: message.content }],
        api: 'openai-completions',
        provider: String(input.provider.id),
        model: input.modelId,
        usage: { ...EMPTY_USAGE, cost: { ...EMPTY_USAGE.cost } },
        stopReason: 'stop',
        timestamp: Date.now()
      }
    }
    return {
      role: 'user',
      content: message.content,
      timestamp: Date.now()
    }
  })
}

/* 请求中止控制器 */
const controllers = new Map<string, AbortController>()

/* 睡眠 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* 提取助手文本 */
function textOfMessage(message: AssistantMessage): string {
  return message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
}

/* 中止指定对话 */
export function abortChat(requestId: string): void {
  controllers.get(requestId)?.abort()
}

/* 执行一次流式对话 */
export async function runChat(
  input: BotChatInput,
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
        const { models, model } = await resolveModel(input.provider, input.modelId)
        const stream = models.streamSimple(
          model,
          {
            systemPrompt: input.systemPrompt,
            messages: toPiMessages(input)
          },
          {
            temperature: input.temperature,
            maxTokens: input.maxTokens,
            timeoutMs: input.timeoutMs ?? REQUEST_TIMEOUT_MS,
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
            const finalText = textOfMessage(event.message)
            /* 有些供应商只在 done 中给出完整文本：补齐未流式输出的部分 */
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
