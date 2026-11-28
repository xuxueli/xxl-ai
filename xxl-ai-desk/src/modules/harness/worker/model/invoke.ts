/*
 * 模型调用统一入口：一次性补全（记忆 / 摘要）复用同一套模型解析、trace 与超时。
 *   - 流式调用仍由 Loop 使用 models.streamSimple；
 *   - 本文件只关心「怎么调模型」，不关心业务提示词与重试策略。
 *
 * @author xuxueli 2026-11-29
 */

import { randomUUID } from 'crypto'
import type { Message, MutableModels } from '@earendil-works/pi-ai'
import { translate, type AppLanguage } from '@modules/common/shared/i18n'
import { buildModels } from './build'
import {
  beginTraceRun,
  createTraceHooks,
  createTraceTarget,
  endTraceRun,
  handleTraceMessageEnd
} from './trace'
import type { ProviderModelConfig } from '../../shared/protocol'

/* 一次性补全入参 */
export interface CompleteInput {
  provider: ProviderModelConfig
  modelId: string
  language: AppLanguage
  systemPrompt: string
  userContent: string
  temperature: number
  maxTokens: number
  timeoutMs: number
  /* trace 来源：memory / summary */
  trace?: { sessionId: number; source: 'memory' | 'summary' }
}

/* 构建 Models 并解析目标模型：缺失时给出与对话一致的错误 */
export async function resolveModel(
  provider: ProviderModelConfig,
  modelId: string,
  language: AppLanguage
): Promise<{
  models: MutableModels
  model: NonNullable<ReturnType<MutableModels['getModel']>>
}> {
  const models = await buildModels([provider])
  const model = models.getModel(String(provider.id), modelId)
  if (!model) {
    throw new Error(
      translate(language, 'runtime.error.modelNotFound', [provider.id, modelId])
    )
  }
  return { models, model }
}

/* 一次性补全：低温度、固定模板调用方负责，只返回消息 */
export async function completeText(input: CompleteInput): Promise<Message> {
  const { models, model } = await resolveModel(input.provider, input.modelId, input.language)
  const tracing = Boolean(input.trace?.sessionId)
  const traceTarget = tracing && input.trace
    ? createTraceTarget(input.trace.sessionId, input.trace.source)
    : null
  if (traceTarget) {
    beginTraceRun(traceTarget, randomUUID(), input.provider.id, input.modelId)
  }
  try {
    const message = await models.completeSimple(
      model,
      {
        systemPrompt: input.systemPrompt,
        messages: [
          {
            role: 'user',
            content: input.userContent,
            timestamp: Date.now()
          }
        ]
      },
      {
        temperature: input.temperature,
        maxTokens: input.maxTokens,
        timeoutMs: input.timeoutMs,
        ...(traceTarget
          ? createTraceHooks(traceTarget, input.provider.id, input.modelId)
          : {})
      }
    )
    if (traceTarget) {
      handleTraceMessageEnd(traceTarget, message)
      endTraceRun(traceTarget)
    }
    return message
  } catch (error) {
    if (traceTarget) {
      endTraceRun(traceTarget, (error as Error).message)
    }
    throw error
  }
}

/* 只取文本块，作为生成正文 */
export function textOf(message: Message): string {
  if (typeof message.content === 'string') {
    return message.content.trim()
  }
  return message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim()
}
