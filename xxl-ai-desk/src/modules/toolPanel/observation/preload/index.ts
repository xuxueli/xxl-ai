/*
 * 观测域 preload API 片段。
 * @author xuxueli 2026-12-05
 */

import { ipcRenderer } from 'electron'
import type { ObservationApi } from '../shared/api'
import { OBSERVATION_IPC } from '../shared/ipc'

export const observationApi: ObservationApi = {
  summary: (sessionId) => ipcRenderer.invoke(OBSERVATION_IPC.summary, sessionId),
  saveSummary: (sessionId, content) =>
    ipcRenderer.invoke(OBSERVATION_IPC.saveSummary, sessionId, content)
}
