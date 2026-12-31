/*
 * Computer Use 系统权限契约：屏幕录制与辅助功能授权状态。
 *   - macOS 需要屏幕录制（截图）与辅助功能（键鼠输入）；
 *   - Windows / Linux 无系统级授权，统一返回 not-required。
 *
 * @author xuxueli 2027-01-01
 */

/* 电脑操控依赖的系统权限类型 */
export type ComputerPermissionKind = 'screen' | 'accessibility'

/* 单项权限状态：macOS TCC 状态 + 非 macOS 的 not-required */
export type ComputerPermissionState =
  | 'granted'
  | 'denied'
  | 'restricted'
  | 'not-determined'
  | 'unknown'
  | 'not-required'

/* 电脑操控系统权限整体状态 */
export interface ComputerPermissionStatus {
  /* 运行平台（darwin / win32 / linux） */
  platform: string
  /* 系统授权列表中显示的应用名（开发模式为 Electron，安装版为 XXL-AI-Desk） */
  appName: string
  /* 是否开发模式（决定授权面板中的应用名与重启提示） */
  devMode: boolean
  /* 是否需要系统授权（仅 macOS 为 true） */
  required: boolean
  /* 屏幕录制权限（截图依赖） */
  screen: ComputerPermissionState
  /* 辅助功能权限（键鼠输入依赖） */
  accessibility: ComputerPermissionState
  /* 两项必需权限是否均已授权（非 macOS 恒为 true） */
  ready: boolean
}
