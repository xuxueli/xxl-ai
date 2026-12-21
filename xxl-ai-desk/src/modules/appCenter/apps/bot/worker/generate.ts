/*
 * Bot 一次补全：记忆压缩 / 任务规划 / 验收共用。
 * @author xuxueli 2026-12-13
 */

import { completeText, textOf } from '@modules/harness/worker'
import type { BotGenerateInput } from '../shared/protocol'

/* 执行一次补全 */
export async function runGenerate(input: BotGenerateInput): Promise<string> {
  const message = await completeText({
    provider: input.provider,
    modelId: input.modelId,
    language: input.language,
    systemPrompt: input.systemPrompt,
    userContent: input.userContent,
    temperature: input.temperature ?? 0.2,
    ...(input.maxTokens ? { maxTokens: input.maxTokens } : {}),
    timeoutMs: input.timeoutMs ?? 120_000
  })
  return textOf(message)
}
