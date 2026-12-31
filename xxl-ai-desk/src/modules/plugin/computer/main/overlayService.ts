/*
 * 电脑操控 - 操作状态浮层与紧急暂停（主进程）：
 *   - 工具开始操作（坐标 / 输入动作）时向渲染层推送会话状态，操作结束后短暂延时收起；
 *   - 浮层由渲染层组件渲染在会话区域右上角，随应用窗口层级自然隐藏，不会穿透覆盖其它软件；
 *   - 维护全局急停快捷键、延迟收起定时器与停止回调（组合根注入，复用会话中止链路）。
 *
 * @author xuxueli 2027-01-01
 */

import { globalShortcut, type BrowserWindow } from 'electron'
import { COMPUTER_IPC, type ComputerOverlayState } from '../shared'

/* 急停快捷键候选：Windows 的 Ctrl+Shift+Esc 被任务管理器占用，换用备选 */
const SHORTCUT_CANDIDATES =
  process.platform === 'win32'
    ? ['CommandOrControl+Alt+Shift+Escape', 'CommandOrControl+Shift+Escape']
    : ['CommandOrControl+Shift+Escape', 'CommandOrControl+Alt+Shift+Escape']

/* 操作结束后延迟收起（毫秒）：覆盖动作后的自动截图，同时避免批量步骤间闪烁 */
const OVERLAY_IDLE_HIDE_MS = 450

/* 浮层最短展示时长（毫秒）：极快动作也保证用户能看见 */
const OVERLAY_MIN_VISIBLE_MS = 700

/* 只观察不改变界面的动作：不触发浮层展示 */
const READ_ONLY_ACTIONS = new Set(['displays', 'cursor', 'screenshot'])

/* 停止回调（组合根注入）：按会话中止当前 Agent 轮次 */
let stopHandler: ((sessionId: number) => void) | null = null

/* 主窗口提供方（组合根注入）：用于向渲染层推送浮层状态 */
let overlayWindowProvider: (() => BrowserWindow | null) | null = null

/* 正在操控桌面的会话集合、首次展示时刻与各自延迟收起定时器 */
const activeSessions = new Set<number>()
const shownAtBySession = new Map<number, number>()
const hideTimers = new Map<number, ReturnType<typeof setTimeout>>()

/* 已注册的急停快捷键 */
let registeredShortcut: string | null = null

/* 注册停止回调（应用启动时调用一次） */
export function setComputerOverlayStopHandler(handler: (sessionId: number) => void): void {
  stopHandler = handler
}

/* 注入主窗口提供方：用于向渲染层推送浮层状态 */
export function setComputerOverlayWindowProvider(
  provider: () => BrowserWindow | null
): void {
  overlayWindowProvider = provider
}

/* 快捷键展示文本 */
function shortcutLabel(accelerator: string): string {
  if (process.platform === 'darwin') {
    return accelerator
      .replace(/CommandOrControl/g, '⌘')
      .replace(/Shift/g, '⇧')
      .replace(/Alt/g, '⌥')
      .replace(/Control/g, '⌃')
      .replace(/Escape/g, 'Esc')
      .split('+')
      .join('')
  }
  return accelerator
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Shift/g, 'Shift')
    .replace(/Alt/g, 'Alt')
    .replace(/Escape/g, 'Esc')
    .split('+')
    .join('+')
}

/* 注册急停快捷键 */
function registerEmergencyShortcut(): void {
  if (registeredShortcut) {
    return
  }
  for (const accelerator of SHORTCUT_CANDIDATES) {
    const registered = globalShortcut.register(accelerator, () => {
      stopComputerActions()
    })
    if (registered) {
      registeredShortcut = accelerator
      return
    }
  }
}

/* 注销急停快捷键 */
function unregisterEmergencyShortcut(): void {
  if (!registeredShortcut) {
    return
  }
  globalShortcut.unregister(registeredShortcut)
  registeredShortcut = null
}

/* 当前浮层状态：活跃会话列表与急停快捷键提示 */
export function getComputerOverlayState(): ComputerOverlayState {
  return {
    sessions: [...activeSessions],
    shortcut: registeredShortcut ? shortcutLabel(registeredShortcut) : ''
  }
}

/* 向渲染层推送浮层状态 */
function emitOverlayState(): void {
  const window = overlayWindowProvider?.()
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) {
    return
  }
  window.webContents.send(COMPUTER_IPC.overlayState, getComputerOverlayState())
}

/* 清理单个会话的延迟收起定时器 */
function clearHideTimer(sessionId: number): void {
  const timer = hideTimers.get(sessionId)
  if (timer) {
    clearTimeout(timer)
    hideTimers.delete(sessionId)
  }
}

/* 清理全部会话状态与定时器 */
function clearAllSessions(): void {
  for (const timer of hideTimers.values()) {
    clearTimeout(timer)
  }
  hideTimers.clear()
  activeSessions.clear()
  shownAtBySession.clear()
}

/* 无活跃会话时注销快捷键并通知渲染层隐藏 */
function deactivateOverlay(): void {
  unregisterEmergencyShortcut()
  emitOverlayState()
}

/* 中止全部正在操控桌面的会话并立即收起浮层 */
export function stopComputerActions(): void {
  const sessions = [...activeSessions]
  clearAllSessions()
  deactivateOverlay()
  for (const sessionId of sessions) {
    stopHandler?.(sessionId)
  }
}

/* 尝试收起会话浮层：保证最短展示时长后再移除会话 */
function attemptHideSession(sessionId: number): void {
  if (!activeSessions.has(sessionId)) {
    return
  }
  const shownAt = shownAtBySession.get(sessionId) ?? 0
  const remain = shownAt > 0 ? Math.max(0, OVERLAY_MIN_VISIBLE_MS - (Date.now() - shownAt)) : 0
  if (remain > 0) {
    hideTimers.set(
      sessionId,
      setTimeout(() => attemptHideSession(sessionId), remain)
    )
    return
  }
  hideTimers.delete(sessionId)
  activeSessions.delete(sessionId)
  shownAtBySession.delete(sessionId)
  if (activeSessions.size === 0) {
    deactivateOverlay()
  } else {
    emitOverlayState()
  }
}

/* 工具开始操作：只对会改变界面的动作展示浮层 */
export function beginComputerAction(sessionId: number, actionType: string): void {
  if (READ_ONLY_ACTIONS.has(actionType)) {
    return
  }
  clearHideTimer(sessionId)
  if (!activeSessions.has(sessionId)) {
    shownAtBySession.set(sessionId, Date.now())
  }
  activeSessions.add(sessionId)
  registerEmergencyShortcut()
  emitOverlayState()
}

/* 工具单步操作结束：延迟片刻收起，覆盖动作后的自动截图并避免批量步骤闪烁 */
export function endComputerAction(sessionId: number): void {
  if (!activeSessions.has(sessionId)) {
    return
  }
  clearHideTimer(sessionId)
  hideTimers.set(
    sessionId,
    setTimeout(() => attemptHideSession(sessionId), OVERLAY_IDLE_HIDE_MS)
  )
}

/* 会话结束或停止：立即收起该会话浮层 */
export function hideComputerOverlay(sessionId: number): void {
  clearHideTimer(sessionId)
  activeSessions.delete(sessionId)
  shownAtBySession.delete(sessionId)
  if (activeSessions.size === 0) {
    deactivateOverlay()
  } else {
    emitOverlayState()
  }
}

/* 立即收起全部浮层（运行时进程退出等场景） */
export function hideAllComputerOverlays(): void {
  clearAllSessions()
  deactivateOverlay()
}

/* 释放浮层资源（应用退出时调用） */
export function disposeComputerOverlay(): void {
  clearAllSessions()
  unregisterEmergencyShortcut()
  stopHandler = null
  overlayWindowProvider = null
}
