/**
 * 定时任务时间工具
 * @author xxl-ai 2026-01-01
 */
import { t } from '@/i18n'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** 时间展示格式化：YYYY-MM-DD HH:mm:ss */
export function formatDateTime(value?: string | number | Date | null): string {
  if (!value) {
    return '-'
  }
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    return String(value)
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** 本地日期区间 → 查询边界：上界取右端次日 0 点 */
export function dayRangeBounds(dates: [string, string] | null): { startTime?: string; endTime?: string } {
  if (!dates) {
    return {}
  }
  const [firstDay, lastDay] = dates
  const start = new Date(`${firstDay}T00:00:00`)
  const end = new Date(`${lastDay}T00:00:00`)
  end.setDate(end.getDate() + 1)
  return {
    startTime: formatDateTime(start),
    endTime: formatDateTime(end)
  }
}

export interface DateRangeShortcut {
  text: string
  value: () => [Date, Date]
}

/** 日期区间快捷项：今天 / 昨天 / 最近 7 天 / 最近 30 天 / 本月 / 上月 */
export function buildDateRangeShortcuts(): DateRangeShortcut[] {
  const now = new Date()
  const startOfDay = (year: number, month: number, day: number): Date => new Date(year, month, day)
  const today = startOfDay(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = startOfDay(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const weekStart = startOfDay(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  const thirtyDayStart = startOfDay(now.getFullYear(), now.getMonth(), now.getDate() - 29)
  const monthStart = startOfDay(now.getFullYear(), now.getMonth(), 1)
  const lastMonthStart = startOfDay(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonthEnd = startOfDay(now.getFullYear(), now.getMonth(), 0)
  return [
    { text: t('common.dateRange.today'), value: () => [today, today] },
    { text: t('common.dateRange.yesterday'), value: () => [yesterday, yesterday] },
    { text: t('common.dateRange.last7Days'), value: () => [weekStart, today] },
    { text: t('common.dateRange.last30Days'), value: () => [thirtyDayStart, today] },
    { text: t('common.dateRange.thisMonth'), value: () => [monthStart, today] },
    { text: t('common.dateRange.lastMonth'), value: () => [lastMonthStart, lastMonthEnd] }
  ]
}
