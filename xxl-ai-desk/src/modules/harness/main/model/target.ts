/*
 * 模型目标解析：会话绑定的供应商 / 模型 → 运行时供应商配置。
 *   - 严格模式给用户明确提示（供应商 / 模型缺失、停用、非对话模型）；
 *   - 宽松模式用于摘要 / 记忆等后台任务，找不到时返回 null 跳过本次生成。
 *
 * @author xuxueli 2026-11-29
 */

import { isSessionModel, type ModelDescriptor } from '@modules/common/shared/model'
import { translate } from '@modules/common/shared/i18n'
import type { HarnessProviderConfig, HarnessSessionSnapshot, HarnessSettings } from '../../shared/ports'

/* 解析结果：成功返回供应商与模型，失败返回可读提示 */
export type TargetResult =
  | { provider: HarnessProviderConfig; modelId: string }
  | { error: string }

/* 会话运行时目标：优先会话绑定，缺失时回退设置默认，再回退供应商首个对话模型 */
export function resolveRuntimeTarget(
  session: HarnessSessionSnapshot,
  settings: HarnessSettings,
  provider: HarnessProviderConfig | null,
  language: string
): TargetResult {
  /* 供应商：会话已指定则必须仍存在且启用；未指定时回退设置默认供应商 */
  if (!provider) {
    return { error: translate(language, 'runtime.providerMissing') }
  }
  if (!provider.enabled) {
    return { error: translate(language, 'runtime.providerDisabled', [provider.name]) }
  }
  /* 模型：会话已指定则必须仍在供应商模型列表内，否则提示更换 */
  if (session.modelId) {
    const bound = provider.models.find((item) => item.id === session.modelId)
    if (!bound) {
      return { error: translate(language, 'runtime.modelMissing', [session.modelId]) }
    }
    /* 嵌入 / 文生图模型不能用于对话，提示重新选择 */
    if (!isSessionModel(bound)) {
      return { error: translate(language, 'runtime.modelNotChat', [session.modelId]) }
    }
    return { provider, modelId: session.modelId }
  }
  /* 未指定模型：回退设置默认模型，其次供应商首个可对话模型 */
  const modelId = pickModel(provider.models, settings.sessionDefaults.modelId)
  if (!modelId) {
    return { error: translate(language, 'runtime.providerNoModel') }
  }
  return { provider, modelId }
}

/* 后台任务目标：只做可用性回退，不产出用户错误提示 */
export function resolveFallbackTarget(
  session: HarnessSessionSnapshot,
  settings: HarnessSettings,
  provider: HarnessProviderConfig | null
): { provider: HarnessProviderConfig; modelId: string } | null {
  if (!provider || !provider.enabled) {
    return null
  }
  const modelId = pickModel(provider.models, session.modelId || settings.sessionDefaults.modelId)
  return modelId ? { provider, modelId } : null
}

/* 选择可对话模型：优先期望值，其次供应商首个可用模型 */
function pickModel(models: ModelDescriptor[], preferred: string): string {
  const sessionModels = models.filter((item) => isSessionModel(item))
  if (preferred && sessionModels.some((item) => item.id === preferred)) {
    return preferred
  }
  return sessionModels[0]?.id ?? ''
}
