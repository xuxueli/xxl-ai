/*
 * 会话模型目标解析：供应商与模型校验、ProviderDTO → 运行时配置转换。
 *   - 供 Bot / Translate 等会话模型消费方复用，错误原因由调用方映射为各自 i18n 文案；
 *   - 不依赖任何业务应用，避免各应用复制同一套校验与字段转换。
 * @author xuxueli 2026-12-19
 */

import { isSessionModel } from '@modules/common/shared/model'
import type { ProviderModelConfig } from '@modules/harness/shared'
import type { ProviderDTO } from '../shared'
import { getProvider } from './providerService'

/* 校验失败原因 */
export type SessionModelFailureReason =
  | 'providerMissing'
  | 'providerDisabled'
  | 'modelMissing'
  | 'modelNotChat'

/* 校验失败详情：携带 i18n 插值参数 */
export interface SessionModelFailure {
  reason: SessionModelFailureReason
  providerName?: string
  modelId?: string
}

/* 解析结果 */
export type SessionModelTarget =
  | { provider: ProviderModelConfig; modelId: string }
  | { failure: SessionModelFailure }

/* ProviderDTO → 运行时供应商配置 */
export function toProviderModelConfig(
  provider: ProviderDTO,
  sessionId = 1
): ProviderModelConfig {
  return {
    id: provider.id,
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    headers: provider.headers,
    models: provider.models,
    sessionId
  }
}

/* 解析启用供应商下的会话模型；失败返回结构化原因 */
export function resolveSessionModelTarget(
  providerId: number,
  modelId: string
): SessionModelTarget {
  if (!providerId) {
    return { failure: { reason: 'providerMissing' } }
  }
  const provider = getProvider(providerId)
  if (!provider) {
    return { failure: { reason: 'providerMissing' } }
  }
  if (!provider.enabled) {
    return { failure: { reason: 'providerDisabled', providerName: provider.name } }
  }
  if (!modelId) {
    return { failure: { reason: 'modelMissing' } }
  }
  const model = provider.models.find((item) => item.id === modelId)
  if (!model) {
    return { failure: { reason: 'modelMissing' } }
  }
  if (!isSessionModel(model)) {
    return { failure: { reason: 'modelNotChat', modelId } }
  }
  return { provider: toProviderModelConfig(provider), modelId }
}
