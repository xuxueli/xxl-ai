/*
 * 时间戳工具纯函数：时间戳与本地 / UTC / ISO 展示互转。
 * @author xuxueli 2026-11-29
 */

/* 时间戳单位 */
export type TimestampUnit = 'seconds' | 'milliseconds'

/* 日期展示结果 */
export interface TimestampInfo {
  local: string
  utc: string
  iso: string
}

/* 两位补零 */
function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/* 本地时间：YYYY-MM-DD HH:mm:ss */
export function formatLocal(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/* UTC 时间：YYYY-MM-DD HH:mm:ss UTC */
export function formatUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
}

/* 日期 → 展示结果 */
export function timestampInfo(date: Date): TimestampInfo {
  return {
    local: formatLocal(date),
    utc: formatUtc(date),
    iso: date.toISOString()
  }
}

/* 时间戳输入 → 日期：非数字或越界返回 null */
export function parseTimestamp(input: string, unit: TimestampUnit): Date | null {
  const value = Number(input.trim())
  if (!input.trim() || !Number.isFinite(value)) {
    return null
  }
  const date = new Date(unit === 'seconds' ? value * 1000 : value)
  return Number.isNaN(date.getTime()) ? null : date
}

/* 日期 → 时间戳字符串 */
export function timestampOf(date: Date, unit: TimestampUnit): string {
  return String(unit === 'seconds' ? Math.floor(date.getTime() / 1000) : date.getTime())
}
