/*
 * Bot 域 preload API 片段。
 * @author xuxueli 2026-12-13
 */

import { ipcRenderer } from 'electron'
import type { BotApi } from '../shared/api'
import { BOT_IPC } from '../shared/ipc'

export const botApi: BotApi = {
  get: () => ipcRenderer.invoke(BOT_IPC.get),
  save: (input) => ipcRenderer.invoke(BOT_IPC.save, input),
  messages: (limit?: number) => ipcRenderer.invoke(BOT_IPC.messages, limit),
  send: (text: string) => ipcRenderer.invoke(BOT_IPC.send, text),
  abort: () => ipcRenderer.invoke(BOT_IPC.abort),
  removeMessage: (id: number) => ipcRenderer.invoke(BOT_IPC.messageRemove, id),
  clearMessages: () => ipcRenderer.invoke(BOT_IPC.messageClear),
  listTasks: () => ipcRenderer.invoke(BOT_IPC.taskList),
  getTask: (id: number) => ipcRenderer.invoke(BOT_IPC.taskGet, id),
  deleteTask: (id: number) => ipcRenderer.invoke(BOT_IPC.taskDelete, id),
  inspectionStatus: () => ipcRenderer.invoke(BOT_IPC.inspection),
  createSession: (projectId: number) => ipcRenderer.invoke(BOT_IPC.sessionCreate, projectId),
  onChanged: (callback) => {
    const listener = (_event: unknown, payload: Parameters<typeof callback>[0]): void =>
      callback(payload)
    ipcRenderer.on(BOT_IPC.changed, listener)
    return () => ipcRenderer.removeListener(BOT_IPC.changed, listener)
  }
}
