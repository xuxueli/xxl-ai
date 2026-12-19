/*
 * Bot 流式对话 loop：装配原生工具、支持中止与重试。
 * @author xuxueli 2026-12-13
 */

import type { AssistantMessage, Message, Tool } from '@earendil-works/pi-ai'
import { resolveModel } from '@modules/harness/worker'
import type { BotChatInput, BotToolCall } from '../../shared/protocol'
import { BOT_TOOL_DEFINITIONS } from '../../shared/tools'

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

/* 原生工具声明：JSON Schema 由 shared/tools 单一维护 */
const TOOLS: Tool[] = BOT_TOOL_DEFINITIONS.map((item) => ({
  name: item.name,
  description: item.description,
  parameters: item.parameters
}))

/* 历史消息 → Pi 消息；助手消息补齐 usage 与工具调用块，工具结果转为 toolResult */
function toPiMessages(input: BotChatInput): Message[] {
  return input.messages.map((message): Message => {
    if (message.role === 'tool') {
      return {
        role: 'toolResult',
        toolCallId: message.toolCallId,
        toolName: message.toolName,
        content: [{ type: 'text', text: message.content || '(no tool output)' }],
        isError: Boolean(message.isError),
        timestamp: Date.now()
      }
    }
    if (message.role === 'assistant') {
      const toolCalls = message.toolCalls ?? []
      return {
        role: 'assistant',
        content: [
          ...(message.content ? [{ type: 'text' as const, text: message.content }] : []),
          ...toolCalls.map((call) => ({
            type: 'toolCall' as const,
            id: call.id,
            name: call.name,
            arguments: call.arguments as never,
            ...(call.argumentsError ? { argumentsError: call.argumentsError } : {})
          }))
        ],
        api: 'openai-completions',
        provider: String(input.provider.id),
        model: input.modelId,
        usage: { ...EMPTY_USAGE, cost: { ...EMPTY_USAGE.cost } },
        stopReason: toolCalls.length > 0 ? 'toolUse' : 'stop',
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

/* 提取助手工具调用 */
function toolCallsOfMessage(message: AssistantMessage): BotToolCall[] {
  return message.content
    .filter((block) => block.type === 'toolCall')
    .map((block) => ({
      id: block.id,
      name: block.name,
      arguments: block.arguments as Record<string, unknown>,
      ...(block.argumentsError ? { argumentsError: block.argumentsError } : {})
    }))
}

/* 中止指定对话 */
export function abortChat(requestId: string): void {
  controllers.get(requestId)?.abort()
}

/* 执行一次流式对话 */
export async function runChat(
  input: BotChatInput,
  onDelta: (text: string) => void
): Promise<{ content: string; aborted: boolean; toolCalls?: BotToolCall[] }> {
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
            messages: toPiMessages(input),
            tools: TOOLS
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
            const toolCalls = toolCallsOfMessage(event.message)
            return {
              content: content || finalText,
              aborted: false,
              ...(toolCalls.length > 0 ? { toolCalls } : {})
            }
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
