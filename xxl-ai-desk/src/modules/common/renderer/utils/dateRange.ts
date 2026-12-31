/*
 * 日期区间筛选快捷项：今天 / 昨天 / 最近 7 天 / 最近 30 天 / 本月 / 上月。
 *   - 统一供 el-date-picker（type="daterange"）的 shortcuts 使用，结束日截止到今天；
 *   - 文案走公共词条 common.dateRange.*。
 * @author xuxueli 2026-12-31
 */
import { t } from '@modules/common/renderer/i18n'

/* Element Plus 日期区间快捷项结构 */
export interface DateRangeShortcut {
  text: string
  value: () => [Date, Date]
}

/* 本地日期 0 点 */
function startOfDay(year: number, month: number, day: number): Date {
  return new Date(year, month, day)
}

/* 构建日期区间快捷项（语言启动后固定，组件内调用一次即可） */
export function buildDateRangeShortcuts(): DateRangeShortcut[] {
  const now = new Date()
  const today = startOfDay(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = startOfDay(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const weekStart = startOfDay(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  const monthStart = startOfDay(now.getFullYear(), now.getMonth(), 1)
  const lastMonthStart = startOfDay(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonthEnd = startOfDay(now.getFullYear(), now.getMonth(), 0)
  const thirtyDayStart = startOfDay(now.getFullYear(), now.getMonth(), now.getDate() - 29)

  return [
    { text: t('common.dateRange.today'), value: () => [today, today] },
    { text: t('common.dateRange.yesterday'), value: () => [yesterday, yesterday] },
    { text: t('common.dateRange.last7Days'), value: () => [weekStart, today] },
    { text: t('common.dateRange.last30Days'), value: () => [thirtyDayStart, today] },
    { text: t('common.dateRange.thisMonth'), value: () => [monthStart, today] },
    { text: t('common.dateRange.lastMonth'), value: () => [lastMonthStart, lastMonthEnd] }
  ]
}
