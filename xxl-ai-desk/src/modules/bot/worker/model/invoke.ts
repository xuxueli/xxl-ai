/*
 * Bot 模型调用：解析目标模型与一次性补全。
 * @author xuxueli 2026-12-13
 */

import type { Message, MutableModels } from '@earendil-works/pi-ai'
import type { BotProviderConfig } from '../../shared/provider'
import { buildModels } from './build'

/* 解析模型 */
export async function resolveModel(
  provider: BotProviderConfig,
  modelId: string
): Promise<{
  models: MutableModels
  model: NonNullable<ReturnType<MutableModels['getModel']>>
}> {
  const models = await buildModels([provider])
  const model = models.getModel(String(provider.id), modelId)
  if (!model) {
    throw new Error(`模型未找到：${provider.id}/${modelId}`)
  }
  return { models, model }
}

/* 一次补全 */
export async function completeText(input: {
  provider: BotProviderConfig
  modelId: string
  systemPrompt: string
  userContent: string
  temperature: number
  maxTokens: number
  timeoutMs: number
}): Promise<Message> {
  const { models, model } = await resolveModel(input.provider, input.modelId)
  return models.completeSimple(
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
      timeoutMs: input.timeoutMs
    }
  )
}

/* 取文本正文 */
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
