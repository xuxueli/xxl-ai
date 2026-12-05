/*
 * 观测域 IPC 注册：会话摘要。
 * @author xuxueli 2026-12-05
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { OBSERVATION_IPC } from '../shared/ipc'
import { getSessionSummaryInfo, saveSessionSummaryInfo } from './observationService'

export function registerObservationIpc(ipc: IpcContext): void {
  ipc.handle(OBSERVATION_IPC.summary, (_event, sessionId: number) =>
    getSessionSummaryInfo(sessionId)
  )
  ipc.handle(OBSERVATION_IPC.saveSummary, (_event, sessionId: number, content: string) =>
    saveSessionSummaryInfo(sessionId, content)
  )
}
