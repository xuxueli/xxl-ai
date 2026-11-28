/*
 * 会话状态机出口：状态落库与对外事件保持同一处，避免 Loop / 交互各自回写。
 * @author xuxueli 2026-11-29
 */

import type { SessionStatus } from '../../shared/session'
import { harnessDeps } from '../wiring'

/* 写入会话状态并通知渲染层（幂等：重复状态由渲染层忽略） */
export function setSessionStatus(sessionId: number, status: SessionStatus): void {
  if (!sessionId) {
    return
  }
  const { store, events } = harnessDeps()
  /* 会话已删除：迟到状态不再落库 / 下发 */
  if (!store.isSessionActive(sessionId)) {
    return
  }
  store.updateSessionStatus(sessionId, status)
  events.event({ sessionId, type: 'status', status })
}
