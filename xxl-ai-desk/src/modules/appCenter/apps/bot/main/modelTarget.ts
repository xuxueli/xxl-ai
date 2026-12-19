/*
 * Bot 模型目标解析：复用供应商域会话模型校验，转换为 Bot i18n 错误文案。
 * @author xuxueli 2026-12-13
 */

import { t } from '@modules/common/main/i18n'
import {
  getProvider,
  resolveSessionModelTarget,
  type SessionModelFailure
} from '@modules/settings/provider/main'
import type { ProviderModelConfig } from '@modules/harness/shared'
import type { BotDTO, BotProjectBinding } from '../shared/contracts'

/* 解析结果 */
export type BotTarget =
  | {
      provider: ProviderModelConfig
      modelId: string
      projectId: number
      agentId: number
      resourcePermission: BotProjectBinding['resourcePermission']
    }
  | { error: string }

/* 校验失败原因 → Bot 错误文案 */
function failureMessage(failure: SessionModelFailure): string {
  switch (failure.reason) {
    case 'providerMissing':
      return t('bot.error.providerMissing')
    case 'providerDisabled':
      return t('bot.error.providerDisabled', [failure.providerName ?? ''])
    case 'modelMissing':
      return t('bot.error.modelMissing')
    case 'modelNotChat':
      return t('bot.error.modelNotChat', [failure.modelId ?? ''])
  }
}

/* 解析供应商与模型：失败返回可读错误 */
function resolveProvider(
  providerId: number,
  modelId: string
): { provider: ProviderModelConfig; modelId: string } | { error: string } {
  const target = resolveSessionModelTarget(providerId, modelId)
  if ('failure' in target) {
    return { error: failureMessage(target.failure) }
  }
  return { provider: target.provider, modelId: target.modelId }
}

/* Bot 对话目标：Bot 默认 → 设置默认 */
export function resolveBotChatTarget(
  bot: BotDTO
): { provider: ProviderModelConfig; modelId: string } | { error: string } {
  return resolveProvider(bot.providerId, bot.modelId)
}

/* 项目绑定目标：绑定预设 → Bot 默认 → 设置默认 */
export function resolveBotTarget(
  bot: BotDTO,
  binding: BotProjectBinding
): BotTarget {
  const providerId = binding.providerId || bot.providerId
  const modelId = binding.modelId || bot.modelId
  const target = resolveProvider(providerId, modelId)
  if ('error' in target) {
    return target
  }
  return {
    provider: target.provider,
    modelId: target.modelId,
    projectId: binding.projectId,
    agentId: binding.agentId,
    resourcePermission: binding.resourcePermission
  }
}

/* 保存时的项目级模型校验：只校验显式填写的预设 */
export function validateBindingModel(binding: BotProjectBinding, fallbackProviderId: number): void {
  const providerId = binding.providerId || fallbackProviderId
  if (!providerId) {
    return
  }
  if (!binding.modelId) {
    const provider = getProvider(providerId)
    if (!provider) {
      throw new Error(t('bot.error.providerMissing'))
    }
    if (!provider.enabled) {
      throw new Error(t('bot.error.providerDisabled', [provider.name]))
    }
    return
  }
  const target = resolveSessionModelTarget(providerId, binding.modelId)
  if ('failure' in target) {
    throw new Error(failureMessage(target.failure))
  }
}
