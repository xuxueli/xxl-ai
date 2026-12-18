/*
 * 对话域 IPC 注册：会话数据与对话入口。
 *   - 会话数据读写仍在 chat；
 *   - 一轮对话的 Loop、运行时装配与交互由 Harness 负责。
 *
 * @author xuxueli 2026-11-29
 */

import type { IpcContext } from '@modules/common/main/ipc'
import type { WorkspaceFile } from '@modules/chat/shared'
import { CHAT_IPC, SESSION_IPC } from '../shared/ipc'
import { createSession, deleteMessages, deleteSession, getConversation, getConversationMessages, listMessageEvents, listSessions, settleInterruptedSessions, updateSession, validateSessionAttachments } from './sessionService'
import { setSessionMetricsSink } from './metricsService'
import { abortTurn, onSessionRuntimeDiscard, resolveInteraction, runTurn } from '@modules/harness'

export function registerChatIpc(ipc: IpcContext): void {
  /* 指标快照走独立推送通道 */
  setSessionMetricsSink((payload) => ipc.send(SESSION_IPC.metrics, payload))
  /* 上一进程遗留的运行中 / 等待确认会话：启动时结算为失败，避免外部一直看到运行中 */
  settleInterruptedSessions()
  ipc.handle(SESSION_IPC.list, () => listSessions())
  ipc.handle(SESSION_IPC.create, (_event, input) => {
    /* 触发来源只允许主进程写入：渲染层新建会话固定为用户手动 */
    const { triggerType: _triggerType, scheduleTaskId: _scheduleTaskId, ...rest } = input ?? {}
    return createSession(rest)
  })
  /* 会话配置变更：只落库；运行时按装配指纹在下一轮自动重建，当前轮次不中断 */
  ipc.handle(SESSION_IPC.update, (_event, id: number, patch) => updateSession(id, patch))
  ipc.handle(SESSION_IPC.rename, (_event, id: number, title: string) => {
    updateSession(id, { title })
  })
  ipc.handle(SESSION_IPC.remove, async (_event, id: number) => {
    await onSessionRuntimeDiscard(id)
    deleteSession(id)
  })
  ipc.handle(SESSION_IPC.conversation, (_event, sessionId: number) => getConversation(sessionId))
  ipc.handle(SESSION_IPC.messageEvents, (_event, sessionId: number, messageId: number) =>
    listMessageEvents(sessionId, messageId)
  )
  ipc.handle(SESSION_IPC.conversationMessages, (_event, query) => getConversationMessages(query))
  ipc.handle(SESSION_IPC.deleteMessages, async (_event, sessionId: number, ids: number[]) => {
    await onSessionRuntimeDiscard(sessionId)
    deleteMessages(sessionId, ids)
  })

  ipc.handle(CHAT_IPC.send, async (_event, input: { sessionId: number; text: string; attachments?: WorkspaceFile[] }) => {
    const attachments = await validateSessionAttachments(input.sessionId, input.attachments)
    return runTurn({ ...input, attachments })
  })
  ipc.handle(CHAT_IPC.abort, (_event, sessionId: number) => abortTurn(sessionId))
  ipc.handle(CHAT_IPC.interactionRespond, (_event, requestId: string, result) =>
    resolveInteraction(requestId, result)
  )
}
