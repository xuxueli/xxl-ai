/*
 * 对话域 preload API 契约。
 * @author xuxueli 2026-11-07
 */

import type { ChatEvent, ChatInteractionCancel, ChatInteractionPrompt, InteractionResult } from './contracts'
import type { SessionMetricsEvent } from './metrics'
import type { SessionConversation, SessionDTO, SessionMessagePage, SessionMessagePageQuery, StoredMessageEvent, WorkspaceFile } from './session'

export interface SessionApi {
  list(): Promise<SessionDTO[]>
  create(input?: Omit<Partial<SessionDTO>, 'id'>): Promise<SessionDTO>
  update(id: number, patch: Partial<SessionDTO>): Promise<SessionDTO>
  rename(id: number, title: string): Promise<void>
  remove(id: number): Promise<void>
  conversation(sessionId: number): Promise<SessionConversation>
  /* 按消息异步加载执行事件：仅展开会话过程时调用 */
  messageEvents(sessionId: number, messageId: number): Promise<StoredMessageEvent[]>
  conversationMessages(query: SessionMessagePageQuery): Promise<SessionMessagePage>
  removeMessages(sessionId: number, ids: number[]): Promise<void>
  /* 会话新增 / 更新后的列表变更通知（定时任务后台创建会话等） */
  onChanged(cb: (payload: { sessionId: number }) => void): () => void
  /* 会话指标快照推送 */
  onMetrics(cb: (payload: SessionMetricsEvent) => void): () => void
}

export interface ChatApi {
  send(input: { sessionId: number; text: string; attachments?: WorkspaceFile[] }): Promise<void>
  abort(sessionId: number): Promise<void>
  onEvent(cb: (event: ChatEvent) => void): () => void
  onInteraction(cb: (prompt: ChatInteractionPrompt) => void): () => void
  onInteractionCancel(cb: (payload: ChatInteractionCancel) => void): () => void
  respondInteraction(requestId: string, result: InteractionResult): Promise<void>
}
