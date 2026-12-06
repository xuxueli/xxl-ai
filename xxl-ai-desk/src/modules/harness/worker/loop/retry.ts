/*
 * Loop 重试策略：最大连续失败次数与重试间隔。
 *
 * @author xuxueli 2026-11-29
 */

/* 重试间隔（毫秒） */
export const RETRY_DELAY_MS = 3_000

/* 最大连续失败次数：达到后本轮按失败结束（首次 + 最多 4 次重试） */
export const MAX_CONSECUTIVE_FAILURES = 5

/* 重试退避 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
