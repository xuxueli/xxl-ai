/*
 * Computer Use preload API 片段：系统权限状态与授权面板跳转。
 * @author xuxueli 2027-01-01
 */

import { ipcRenderer } from 'electron'
import type { ComputerApi } from '../shared/api'
import { COMPUTER_IPC } from '../shared/ipc'

export const computerApi: ComputerApi = {
  getPermissionStatus: () => ipcRenderer.invoke(COMPUTER_IPC.permissionStatus),
  openPermissionSettings: (kind) => ipcRenderer.invoke(COMPUTER_IPC.openPermissionSettings, kind)
}
