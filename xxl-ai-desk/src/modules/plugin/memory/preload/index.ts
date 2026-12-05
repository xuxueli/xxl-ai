/*
 * 长期记忆域 preload API 片段。
 * @author xuxueli 2026-12-05
 */

import { ipcRenderer } from 'electron'
import type { MemoryApi } from '../shared/api'
import { MEMORY_IPC } from '../shared/ipc'

export const memoryApi: MemoryApi = {
  list: () => ipcRenderer.invoke(MEMORY_IPC.list),
  save: (input) => ipcRenderer.invoke(MEMORY_IPC.save, input)
}
