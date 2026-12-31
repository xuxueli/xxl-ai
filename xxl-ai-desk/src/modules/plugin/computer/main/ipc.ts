/*
 * Computer Use IPC 注册：系统权限状态查询与授权面板跳转。
 * @author xuxueli 2027-01-01
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { COMPUTER_IPC } from '../shared/ipc'
import type { ComputerPermissionKind } from '../shared'
import { getComputerPermissionStatus, openComputerPermissionSettings } from './permissions'
import { getComputerOverlayState, stopComputerActions } from './overlayService'

export function registerComputerIpc(ipc: IpcContext): void {
  ipc.handle(COMPUTER_IPC.permissionStatus, () => getComputerPermissionStatus())
  ipc.handle(COMPUTER_IPC.openPermissionSettings, (_event, kind: ComputerPermissionKind) =>
    openComputerPermissionSettings(kind)
  )
  ipc.handle(COMPUTER_IPC.overlayStateGet, () => getComputerOverlayState())
  ipc.handle(COMPUTER_IPC.overlayStop, () => stopComputerActions())
}
