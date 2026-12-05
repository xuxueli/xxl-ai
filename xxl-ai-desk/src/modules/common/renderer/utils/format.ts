/*
 * 通用展示格式化：日期时间、Token 与耗时。
 *   - 供 chat / schedule / observation / plugin 等渲染层共用，避免各域各写一份；
 *   - 用户可见单位走 i18n，数字格式跟随语言。
 * @author xuxueli 2026-11-29
 */

import { t } from '@modules/common/renderer/i18n'

/* 两位补零 */
function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/* ISO → 本地 YYYY-MM-DD HH:mm；空值或非法值返回空串 */
export function formatDateTime(iso: string): string {
  if (!iso) {
    return ''
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/* ISO → 本地 YYYY-MM-DD HH:mm:ss；空值或非法值返回空串 */
export function formatDateTimeSeconds(iso: string): string {
  if (!iso) {
    return ''
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return `${formatDateTime(iso)}:${pad(date.getSeconds())}`
}

/* ISO → 本地化日期时间（跟随系统 locale）；非法值返回 fallback */
export function formatLocaleDateTime(iso: string, fallback = '—'): string {
  if (!iso) {
    return fallback
  }
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleString()
}

/* ISO → 本地化时间；非法值返回 fallback */
export function formatLocaleTime(iso: string, fallback = '—'): string {
  if (!iso) {
    return fallback
  }
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleTimeString()
}

/* 完整 Token 数字：千分位展示（tooltip 用） */
export function formatTokenCount(value: number, language: string): string {
  return new Intl.NumberFormat(language === 'en' ? 'en-US' : 'zh-CN').format(Math.max(0, value))
}

/* 大数字 Token 紧凑展示：K / M（保留 1 位小数，整数去掉 .0） */
export function formatLargeTokens(value: number): string {
  const tokens = Math.max(0, value)
  if (tokens < 1000) {
    return String(Math.round(tokens))
  }
  const compact =
    tokens < 1_000_000 ? `${(tokens / 1000).toFixed(1)}K` : `${(tokens / 1_000_000).toFixed(1)}M`
  return compact.replace(/\.0([KM])$/, '$1')
}

/* 文件体积展示：B / KB / MB / GB，保留 1 位小数（整数去掉 .0） */
export function formatFileSize(bytes: number): string {
  const size = Math.max(0, bytes)
  if (size < 1024) {
    return `${Math.round(size)} B`
  }
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = size / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(1).replace(/\.0$/, '')} ${units[unitIndex]}`
}

/* 长耗时展示：小时 / 分钟 / 秒，高位为 0 时省略 */
export function formatLongDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return t('common.duration.hour', [hours, minutes])
  }
  if (minutes > 0) {
    return t('common.duration.minute', [minutes, seconds])
  }
  return t('common.duration.second', [seconds])
}
