/**
 * 会话耗时展示：秒 / 分秒，对话轮次与会话观测共用同一套文案。
 *
 * @author xxl-ai 2026-12-12
 */
import { t } from '@/i18n'

/** 秒数 → 本地化时长文案 */
export function formatSeconds(totalSeconds: number): string {
  if (totalSeconds < 60) {
    return t('business.chat.turnDurationSec', [totalSeconds])
  }
  return t('business.chat.turnDurationMinSec', [Math.floor(totalSeconds / 60), totalSeconds % 60])
}
