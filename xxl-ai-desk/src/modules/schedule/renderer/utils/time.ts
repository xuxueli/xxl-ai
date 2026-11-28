/*
 * 定时任务时间工具：日期区间 → 查询边界。
 *   - 时间展示格式化统一走 common/renderer/utils/format。
 * @author xuxueli 2026-11-15
 */

/*
 * 本地日期区间 → 查询边界：上界取右端次日 0 点，保证右端当天包含在内。
 * 日志查询与日志清理共用，null 表示不限时间。
 */
export function dayRangeBounds(dates: [string, string] | null): {
  startTime?: string
  endTime?: string
} {
  if (!dates) {
    return {}
  }
  const [firstDay, lastDay] = dates
  const start = new Date(`${firstDay}T00:00:00`)
  const end = new Date(`${lastDay}T00:00:00`)
  end.setDate(end.getDate() + 1)
  return { startTime: start.toISOString(), endTime: end.toISOString() }
}
