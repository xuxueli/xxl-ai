/*
 * 观测域 IPC 注册：会话消息与模型通讯记录。
 * @author xuxueli 2026-11-07
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { listSessionMessagePage } from '@modules/chat/main'
import { OBSERVATION_IPC } from '../shared/ipc'
import { clearTraces, getSessionSummaryInfo, listMessagePage, listTraces } from './observationService'

export function registerObservationIpc(ipc: IpcContext): void {
  ipc.handle(OBSERVATION_IPC.messages, (_event, query) =>
    listMessagePage(query, listSessionMessagePage)
  )
  ipc.handle(OBSERVATION_IPC.traces, (_event, query) => listTraces(query))
  ipc.handle(OBSERVATION_IPC.summary, (_event, sessionId: number) =>
    getSessionSummaryInfo(sessionId)
  )
  ipc.handle(OBSERVATION_IPC.clear, (_event, sessionId: number) => clearTraces(sessionId))
}
