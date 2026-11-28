/*
 * 观测域 preload API 契约。
 * @author xuxueli 2026-11-07
 */

import type { PageResult } from '@modules/common/shared/contracts/pagination'
import type { StoredMessage } from '@modules/chat/shared'
import type { ObservationQuery, LlmTraceDTO, SessionSummaryDTO } from './contracts'

export interface ObservationApi {
  messages(query: ObservationQuery): Promise<PageResult<StoredMessage>>
  traces(query: ObservationQuery): Promise<PageResult<LlmTraceDTO>>
  summary(sessionId: number): Promise<SessionSummaryDTO>
  clearTraces(sessionId: number): Promise<void>
}
