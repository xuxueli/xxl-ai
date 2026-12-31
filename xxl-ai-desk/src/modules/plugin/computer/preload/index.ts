/*
 * Computer Use preload API 片段：系统权限状态、授权面板与操作状态浮层。
 * @author xuxueli 2027-01-01
 */

import { ipcRenderer } from 'electron'
import type { ComputerApi } from '../shared/api'
import { COMPUTER_IPC } from '../shared/ipc'

export const computerApi: ComputerApi = {
  getPermissionStatus: () => ipcRenderer.invoke(COMPUTER_IPC.permissionStatus),
  openPermissionSettings: (kind) => ipcRenderer.invoke(COMPUTER_IPC.openPermissionSettings, kind),
  getOverlayState: () => ipcRenderer.invoke(COMPUTER_IPC.overlayStateGet),
  onOverlayState: (callback) => {
    const listener = (_event: unknown, state: Parameters<typeof callback>[0]): void =>
      callback(state)
    ipcRenderer.on(COMPUTER_IPC.overlayState, listener)
    return () => ipcRenderer.removeListener(COMPUTER_IPC.overlayState, listener)
  },
  stopOverlay: () => ipcRenderer.invoke(COMPUTER_IPC.overlayStop)
}
