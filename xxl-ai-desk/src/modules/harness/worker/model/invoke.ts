/*
 * 模型调用统一入口：一次性补全（记忆 / 摘要）复用同一套模型解析、trace 与超时。
 *   - 流式调用仍由 Loop 使用 models.streamSimple；
 *   - 本文件只关心「怎么调模型」，不关心业务提示词与重试策略。
 *
 * @author xuxueli 2026-11-29
 */

import type { AssistantMessage, Message, MutableModels } from '@earendil-works/pi-ai'
import { translate, type AppLanguage } from '@modules/common/shared/i18n'
import { buildModels } from './build'
import type { ProviderModelConfig } from '../../shared/provider'

/* 一次性补全入参 */
export interface CompleteInput {
  provider: ProviderModelConfig
  modelId: string
  language: AppLanguage
  systemPrompt: string
  userContent: string
  temperature: number
  /* 输出 token 上限：缺省不发送，由供应商使用默认值（避免推理模型思考耗尽预算导致正文为空） */
  maxTokens?: number
  timeoutMs: number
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

/* 一次性补全：低温度、固定模板调用方负责，校验终态后返回消息 */
export async function completeText(input: CompleteInput): Promise<AssistantMessage> {
  const { models, model } = await resolveModel(input.provider, input.modelId, input.language)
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
      /* 仅显式指定时传递；默认不设上限，避免推理模型思考耗尽预算导致正文为空 */
      ...(input.maxTokens ? { maxTokens: input.maxTokens } : {}),
      timeoutMs: input.timeoutMs
    }
  )
  /* pi-ai completeSimple 异常时以 stopReason=error/aborted 返回而非抛错，需显式抛出真实原因 */
  if (message.stopReason === 'error' || message.stopReason === 'aborted') {
    throw new Error(message.errorMessage?.trim() || translate(input.language, 'runtime.modelError'))
  }
  /* 输出达到长度上限且无正文（常见于思考耗尽预算）：透传用量并抛出明确错误，由主进程统一落盘 */
  if (message.stopReason === 'length' && !textOf(message)) {
    const output = message.usage?.output ?? 0
    const reasoning = message.usage?.reasoning ?? 0
    throw new Error(
      translate(input.language, 'runtime.error.completionTruncatedEmpty', [output, reasoning])
    )
  }
  return message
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
