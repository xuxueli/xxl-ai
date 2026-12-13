/*
 * Bot 模型目标解析：Bot 对话 / 项目绑定的供应商与模型校验。
 * @author xuxueli 2026-12-13
 */

import { isSessionModel } from '@modules/common/shared/model'
import { t } from '@modules/common/main/i18n'
import { getProvider } from '@modules/settings/provider/main'
import type { BotProviderConfig } from '../shared/provider'
import type { BotDTO, BotProjectBinding } from '../shared/contracts'

/* 解析结果 */
export type BotTarget =
  | {
      provider: BotProviderConfig
      modelId: string
      projectId: number
      agentId: number
      resourcePermission: BotProjectBinding['resourcePermission']
    }
  | { error: string }

/* ProviderDTO → Bot 运行时配置 */
function toProviderConfig(provider: {
  id: number
  name: string
  baseUrl: string
  apiKey?: string
  headers: Record<string, string>
  models: Array<{ id: string; contextWindow: number }>
}): BotProviderConfig {
  return {
    id: provider.id,
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey ?? '',
    headers: provider.headers,
    models: provider.models,
    sessionId: 1
  }
}

/* 校验供应商与模型，返回可读错误 */
function resolveProvider(
  providerId: number,
  modelId: string
): { provider: BotProviderConfig; modelId: string } | { error: string } {
  if (!providerId) {
    return { error: t('bot.error.providerMissing') }
  }
  const provider = getProvider(providerId)
  if (!provider) {
    return { error: t('bot.error.providerMissing') }
  }
  if (!provider.enabled) {
    return { error: t('bot.error.providerDisabled', [provider.name]) }
  }
  if (!modelId) {
    return { error: t('bot.error.modelMissing') }
  }
  const model = provider.models.find((item) => item.id === modelId)
  if (!model) {
    return { error: t('bot.error.modelMissing') }
  }
  if (!isSessionModel(model)) {
    return { error: t('bot.error.modelNotChat', [modelId]) }
  }
  return { provider: toProviderConfig(provider), modelId }
}

/* Bot 对话目标：Bot 默认 → 设置默认 */
export function resolveBotChatTarget(
  bot: BotDTO
): { provider: BotProviderConfig; modelId: string } | { error: string } {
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
  const provider = getProvider(providerId)
  if (!provider) {
    throw new Error(t('bot.error.providerMissing'))
  }
  if (!provider.enabled) {
    throw new Error(t('bot.error.providerDisabled', [provider.name]))
  }
  if (!binding.modelId) {
    return
  }
  const model = provider.models.find((item) => item.id === binding.modelId)
  if (!model) {
    throw new Error(t('bot.error.modelMissing'))
  }
  if (!isSessionModel(model)) {
    throw new Error(t('bot.error.modelNotChat', [binding.modelId]))
  }
}
