/*
 * 会话观测服务：会话摘要只读查询。
 *   - 会话消息 / 模型通讯由渲染层读取会话详情；
 *   - 事件正文生命周期由 chat 域负责。
 * @author xuxueli 2026-12-06
 */

import type { SessionSummaryDTO } from '@modules/toolPanel/observation/shared'
import { SESSION_SUMMARY_MAX_CHARS } from '@modules/chat/shared'
import { clipMarkdown } from '@modules/common/shared'
import { countTurnsAfter, getSessionSummary, saveSessionSummary } from '@modules/chat/main'

/* 会话摘要只读信息 */
export function getSessionSummaryInfo(sessionId: number): SessionSummaryDTO {
  if (!sessionId) {
    return { content: '', lastMessageId: 0, updateTime: '', turnsAfter: 0 }
  }
  const state = getSessionSummary(sessionId)
  return {
    content: state.summary,
    lastMessageId: state.lastMessageId,
    updateTime: state.updateTime,
    turnsAfter: countTurnsAfter(sessionId, state.lastMessageId)
  }
}

/* 手动保存摘要：保留当前摘要游标，仅供会话观测编辑 */
export function saveSessionSummaryInfo(sessionId: number, content: string): SessionSummaryDTO {
  if (!sessionId) {
    return { content: '', lastMessageId: 0, updateTime: '', turnsAfter: 0 }
  }
  const current = getSessionSummary(sessionId)
  const saved = saveSessionSummary(
    sessionId,
    clipMarkdown(content, SESSION_SUMMARY_MAX_CHARS),
    current.lastMessageId
  )
  return {
    content: saved.summary,
    lastMessageId: saved.lastMessageId,
    updateTime: saved.updateTime,
    turnsAfter: countTurnsAfter(sessionId, saved.lastMessageId)
  }
}
