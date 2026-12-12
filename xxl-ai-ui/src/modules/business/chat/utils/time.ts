/**
 * 会话时间解析：兼容 yyyy-MM-dd HH:mm:ss 与 ISO（含毫秒 / 时区）。
 *
 * @author xxl-ai 2026-12-12
 */

/** 时间文本 → 毫秒时间戳；无法解析返回 undefined */
export function parseTimeValue(value?: string): number | undefined {
  if (!value) return undefined
  const direct = new Date(value).getTime()
  if (!Number.isNaN(direct)) return direct
  /* 兼容 Safari 对 yyyy-MM-dd HH:mm:ss 的解析差异 */
  const fallback = new Date(value.replace(/-/g, '/').replace('T', ' ').replace(/\.\d+/, '')).getTime()
  return Number.isNaN(fallback) ? undefined : fallback
}
