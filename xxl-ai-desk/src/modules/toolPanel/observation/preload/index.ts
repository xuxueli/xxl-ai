/*
 * 观测域 preload API 片段。
 * @author xuxueli 2026-11-07
 */

import { ipcRenderer } from 'electron'
import type { ObservationApi } from '../shared/api'
import { OBSERVATION_IPC } from '../shared/ipc'

export const observationApi: ObservationApi = {
  messages: (query) => ipcRenderer.invoke(OBSERVATION_IPC.messages, query),
  traces: (query) => ipcRenderer.invoke(OBSERVATION_IPC.traces, query),
  summary: (sessionId) => ipcRenderer.invoke(OBSERVATION_IPC.summary, sessionId),
  clearTraces: (sessionId: number) => ipcRenderer.invoke(OBSERVATION_IPC.clear, sessionId)
}
