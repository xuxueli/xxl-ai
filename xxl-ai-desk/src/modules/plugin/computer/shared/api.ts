/*
 * Computer Use 渲染层 API 契约：系统权限状态查询与授权面板跳转。
 * @author xuxueli 2027-01-01
 */

import type { ComputerPermissionKind, ComputerPermissionStatus } from './permissions'

export interface ComputerApi {
  /* 查询当前电脑操控系统权限状态 */
  getPermissionStatus(): Promise<ComputerPermissionStatus>
  /* 打开对应系统授权面板（macOS 会同时触发一次系统授权申请） */
  openPermissionSettings(kind: ComputerPermissionKind): Promise<void>
}
