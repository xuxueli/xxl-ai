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

/* 运行时目标解析：会话必须绑定可用供应商与模型，不做静默回退 */
export function resolveRuntimeTarget(
  session: HarnessSessionSnapshot,
  provider: HarnessProviderConfig | null,
  language: string
): TargetResult {
  /* 供应商：会话已指定则必须仍存在且启用 */
  if (!provider) {
    return { error: translate(language, 'runtime.providerMissing') }
  }
  if (!provider.enabled) {
    return { error: translate(language, 'runtime.providerDisabled', [provider.name]) }
  }
  /* 模型：必须绑定且在供应商模型列表内，禁止回退默认配置 */
  if (!session.modelId) {
    return { error: translate(language, 'runtime.modelRequired') }
  }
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
