/*
 * 翻译应用 preload API 片段。
 * @author xuxueli 2026-12-19
 */

import { ipcRenderer } from 'electron'
import type { TranslateApi } from '../shared/api'
import { TRANSLATE_IPC } from '../shared/ipc'

export const translateApi: TranslateApi = {
  getSettings: () => ipcRenderer.invoke(TRANSLATE_IPC.getSettings),
  saveSettings: (patch) => ipcRenderer.invoke(TRANSLATE_IPC.saveSettings, patch),
  run: (input) => ipcRenderer.invoke(TRANSLATE_IPC.run, input),
  abort: (requestId) => ipcRenderer.invoke(TRANSLATE_IPC.abort, requestId),
  onEvent: (callback) => {
    const listener = (_event: unknown, payload: Parameters<typeof callback>[0]): void =>
      callback(payload)
    ipcRenderer.on(TRANSLATE_IPC.event, listener)
    return () => ipcRenderer.removeListener(TRANSLATE_IPC.event, listener)
  }
}
