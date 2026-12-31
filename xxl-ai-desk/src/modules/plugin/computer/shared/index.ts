/*
 * Computer Use 跨进程公共契约出口。
 * @author xuxueli 2026-12-31
 */

export { COMPUTER_IPC } from './ipc'
export { COMPUTER_BATCH_MAX_STEPS, COMPUTER_SCREENSHOT_MAX_EDGE } from './contracts'
export type { ComputerApi } from './api'
export type {
  ComputerPermissionKind,
  ComputerPermissionState,
  ComputerPermissionStatus
} from './permissions'
export type {
  ComputerAction,
  ComputerDisplayInfo,
  ComputerModifier,
  ComputerMouseButton,
  ComputerOverlayState,
  ComputerResult,
  ComputerScrollDirection
} from './contracts'
