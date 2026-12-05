/*
 * 观测域 preload API 契约。
 * @author xuxueli 2026-12-05
 */

import type { SessionSummaryDTO } from './contracts'

export interface ObservationApi {
  summary(sessionId: number): Promise<SessionSummaryDTO>
  saveSummary(sessionId: number, content: string): Promise<SessionSummaryDTO>
}
