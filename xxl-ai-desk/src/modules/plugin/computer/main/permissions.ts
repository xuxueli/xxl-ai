/*
 * Computer Use 系统权限检查与授权引导（主进程）。
 *   - 屏幕录制权限供 desktopCapturer 截图使用，辅助功能权限供 libnut 键鼠输入使用；
 *   - 授权后 macOS 通常需重启应用生效，错误与界面文案统一提示应用身份与重启；
 *   - 开发模式与安装版的系统授权名称不同（Electron / XXL-AI-Desk），按运行方式动态给出。
 *
 * @author xuxueli 2027-01-01
 */

import { app, desktopCapturer, shell, systemPreferences } from 'electron'
import { t } from '@modules/common/main/i18n'
import type {
  ComputerPermissionKind,
  ComputerPermissionState,
  ComputerPermissionStatus
} from '../shared'

/* 系统设置对应权限面板深链（macOS） */
const PERMISSION_SETTINGS_URL: Record<ComputerPermissionKind, string> = {
  screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
}

/* 系统授权列表中显示的应用名：开发模式为 Electron，安装版为 XXL-AI-Desk */
export function permissionAppName(): string {
  return app.isPackaged ? 'XXL-AI-Desk' : 'Electron'
}

/* 当前平台是否需要系统授权 */
function requiresPermission(): boolean {
  return process.platform === 'darwin'
}

/* 屏幕录制权限状态 */
function screenState(): ComputerPermissionState {
  if (!requiresPermission()) {
    return 'not-required'
  }
  return systemPreferences.getMediaAccessStatus('screen')
}

/* 辅助功能权限状态 */
function accessibilityState(): ComputerPermissionState {
  if (!requiresPermission()) {
    return 'not-required'
  }
  return systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied'
}

/* 屏幕录制权限校验：未授权时返回可读错误，其余平台不拦截 */
export function screenPermissionError(): string | null {
  if (!requiresPermission()) {
    return null
  }
  const status = systemPreferences.getMediaAccessStatus('screen')
  if (status === 'denied' || status === 'restricted') {
    return t('computer.permission.screen', [permissionAppName()])
  }
  return null
}

/* 辅助功能权限校验：未授权时触发一次系统申请并返回可读错误 */
export function accessibilityPermissionError(): string | null {
  if (!requiresPermission()) {
    return null
  }
  if (systemPreferences.isTrustedAccessibilityClient(false)) {
    return null
  }
  systemPreferences.isTrustedAccessibilityClient(true)
  return t('computer.permission.accessibility', [permissionAppName()])
}

/* 查询整体权限状态 */
export function getComputerPermissionStatus(): ComputerPermissionStatus {
  const required = requiresPermission()
  const screen = screenState()
  const accessibility = accessibilityState()
  return {
    platform: process.platform,
    appName: permissionAppName(),
    devMode: !app.isPackaged,
    required,
    screen,
    accessibility,
    ready: !required || (screen === 'granted' && accessibility === 'granted')
  }
}

/* 打开系统授权面板：辅助功能会先触发系统申请，屏幕录制未决定时先触发系统弹窗 */
export async function openComputerPermissionSettings(kind: ComputerPermissionKind): Promise<void> {
  if (!requiresPermission()) {
    return
  }
  if (kind === 'accessibility') {
    /* true 触发系统申请并展示辅助功能授权面板 */
    systemPreferences.isTrustedAccessibilityClient(true)
  } else if (systemPreferences.getMediaAccessStatus('screen') === 'not-determined') {
    /* 首次申请屏幕录制：调用一次最小捕获以触发系统授权弹窗，失败不影响后续打开设置面板 */
    try {
      await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1, height: 1 },
        fetchWindowIcons: false
      })
    } catch {
      /* 忽略，继续打开系统设置面板 */
    }
  }
  await shell.openExternal(PERMISSION_SETTINGS_URL[kind])
}
