/*
 * 翻译模型解析：复用供应商域会话模型校验，转换为翻译 i18n 错误文案。
 * @author xuxueli 2026-12-19
 */

import { t } from '@modules/common/main/i18n'
import {
  resolveSessionModelTarget,
  type SessionModelFailure
} from '@modules/settings/provider/main'
import type { ProviderModelConfig } from '@modules/harness/shared'
import type { TranslateSettings } from '../shared'

/* 解析结果 */
export type TranslateTarget =
  | { provider: ProviderModelConfig; modelId: string }
  | { error: string }

/* 校验失败原因 → 翻译错误文案 */
function failureMessage(failure: SessionModelFailure): string {
  switch (failure.reason) {
    case 'providerMissing':
      return t('translate.error.providerMissing')
    case 'providerDisabled':
      return t('translate.error.providerDisabled', [failure.providerName ?? ''])
    case 'modelMissing':
      return t('translate.error.modelMissing')
    case 'modelNotChat':
      return t('translate.error.modelNotChat', [failure.modelId ?? ''])
  }
}

/* 解析翻译目标模型：必须为启用供应商下的会话模型 */
export function resolveTranslateTarget(settings: TranslateSettings): TranslateTarget {
  const target = resolveSessionModelTarget(settings.providerId, settings.modelId)
  if ('failure' in target) {
    return { error: failureMessage(target.failure) }
  }
  return { provider: target.provider, modelId: target.modelId }
}
