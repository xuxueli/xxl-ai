/*
 * chat 模块主进程公共出口：会话与消息数据能力。
 *   - 一轮对话的 Loop / 运行时由 Harness 负责；
 *   - chat 只暴露会话数据读写，供组合根装配与渲染层使用。
 *
 * @author xuxueli 2026-11-29
 */

export { countSessionsByAgents, createSession, deleteSession, getSession, isSessionRemoved, listMessages, listNewProjectMessages, listSessionIdsByAgent, listSessionIdsByProject, listSessionMessagePage, updateSession } from './sessionService'
export {
  appendTurnMessages,
  countTurnsAfter,
  getSessionSummary,
  listMessagesAfter,
  replaceTurnMessages,
  saveSessionContextBreakdown,
  saveSessionSummary,
  startTurn,
  updateSessionStatus
} from './sessionService'
