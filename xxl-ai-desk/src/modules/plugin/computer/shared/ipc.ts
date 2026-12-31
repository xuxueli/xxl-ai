/*
 * Computer Use IPC 通道：系统权限状态与授权面板跳转。
 * @author xuxueli 2027-01-01
 */

export const COMPUTER_IPC = {
  permissionStatus: 'desk:computer:permission-status',
  openPermissionSettings: 'desk:computer:open-permission-settings',
  overlayState: 'desk:computer:overlay-state',
  overlayStateGet: 'desk:computer:overlay-state-get',
  overlayStop: 'desk:computer:overlay-stop'
} as const
