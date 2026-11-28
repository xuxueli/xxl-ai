/*
 * Loop 重试策略：退避、最大次数与不可重试状态判定。
 *
 * @author xuxueli 2026-11-29
 */

/* 重试间隔（毫秒） */
export const RETRY_DELAY_MS = 3_000

/* 最大重试次数：超过后本轮按失败结束 */
export const MAX_REQUEST_RETRIES = 5

/* 仅 401 / 402 / 403 / 404 不重试，其余异常一律重试 */
const NON_RETRYABLE_STATUS = new Set([401, 402, 403, 404])

/* 重试退避 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* 从异常对象中提取 HTTP 状态码 */
function statusOf(error: unknown): number | undefined {
  const value = error as {
    status?: unknown
    statusCode?: unknown
    code?: unknown
    response?: { status?: unknown }
    error?: { status?: unknown }
  }
  const candidates = [
    value?.status,
    value?.statusCode,
    value?.code,
    value?.response?.status,
    value?.error?.status
  ]
  for (const candidate of candidates) {
    const status = Number(candidate)
    if (Number.isInteger(status)) {
      return status
    }
  }
  return undefined
}

/* 是否为白名单内的不可重试错误（401 / 402 / 403 / 404） */
export function isNonRetryable(error: unknown): boolean {
  const status = statusOf(error)
  if (status !== undefined) {
    return NON_RETRYABLE_STATUS.has(status)
  }
  const message = typeof error === 'string' ? error : (error as Error)?.message ?? ''
  if (/\b(?:HTTP|status(?:\s*code)?|API error)\s*[:=(]?\s*(401|402|403|404)\b/i.test(message)) {
    return true
  }
  if (/^\s*(?:Error:\s*)?(401|402|403|404)\b/i.test(message)) {
    return true
  }
  return /\b(401|402|403|404)\s+(Unauthorized|Payment Required|Forbidden|Not Found)\b/i.test(
    message
  )
}
