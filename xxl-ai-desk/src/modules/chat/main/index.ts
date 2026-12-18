/*
 * chat 模块主进程公共出口：会话与消息数据能力。
 *   - 一轮对话的 Loop / 运行时由 Harness 负责；
 *   - chat 只暴露会话、消息、事件与指标数据能力。
 * @author xuxueli 2026-12-05
 */

export {
  countSessionsByAgents,
  createSession,
  deleteSession,
  getConversation,
  getSession,
  isSessionRemoved,
  listSessionsByProject,
  listHistoryMessages,
  listMessageEvents,
  listHistoryMessagesAfter,
  listMessages,
  listNewProjectMessages,
  listSessionIdsByAgent,
  listSessionIdsByProject,
  updateSession
} from './sessionService'
export {
  appendTurnMessages,
  appendTurnNotice,
  appendTurnToolEvent,
  countTurnsAfter,
  getSessionSummary,
  replaceTurnMessages,
  saveSessionSummary,
  startTurn,
  updateSessionStatus
} from './sessionService'
export {
  emitSessionMetrics,
  rebuildSessionMetrics,
  saveSessionContextUsage,
  setSessionMetricsSink
} from './metricsService'
export { clearAllEventRequests, purgeExpiredEventPayloads } from './eventService'
