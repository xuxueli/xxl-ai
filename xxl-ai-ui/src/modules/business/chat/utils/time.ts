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

/** 消息发送时间：当天仅时分，跨天补充月日（无值返回空） */
export function formatMessageTime(value?: string): string {
  const timestamp = parseTimeValue(value)
  if (timestamp === undefined) return ''
  const date = new Date(timestamp)
  const pad = (part: number) => String(part).padStart(2, '0')
  const hourMinute = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const now = new Date()
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  return sameDay ? hourMinute : `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hourMinute}`
}
