/*
 * 电脑操控 - 操作浮层与紧急暂停（主进程）：
 *   - 工具开始操作（坐标 / 输入动作）时展示浮层，操作结束后短暂延时自动收起；
 *   - 浮层为普通非置顶窗口且不跨工作区，跟随应用窗口层级，不会悬浮穿透到其它软件之上；
 *   - 定位到主窗口会话区域（.chat-content）右上角，提供「停止操控」按钮与急停快捷键；
 *   - 停止回调由组合根注入（复用会话中止链路），本模块只负责窗口、层级与快捷键生命周期。
 *
 * @author xuxueli 2027-01-01
 */

import { BrowserWindow, globalShortcut, screen } from 'electron'
import { t } from '@modules/common/main/i18n'

/* 急停快捷键候选：Windows 的 Ctrl+Shift+Esc 被任务管理器占用，换用备选 */
const SHORTCUT_CANDIDATES =
  process.platform === 'win32'
    ? ['CommandOrControl+Alt+Shift+Escape', 'CommandOrControl+Shift+Escape']
    : ['CommandOrControl+Shift+Escape', 'CommandOrControl+Alt+Shift+Escape']

/* 浮层高度与宽度 */
const OVERLAY_WIDTH = 316
const OVERLAY_HEIGHT = 48

/* 操作结束后延迟收起（毫秒）：覆盖动作后的自动截图，同时避免批量步骤间闪烁 */
const OVERLAY_IDLE_HIDE_MS = 450

/* 浮层最短展示时长（毫秒）：首次创建加载、极快动作也保证用户能看见 */
const OVERLAY_MIN_VISIBLE_MS = 700

/* 只观察不改变界面的动作：不触发浮层展示 */
const READ_ONLY_ACTIONS = new Set(['displays', 'cursor', 'screenshot'])

/* 停止回调（组合根注入）：按会话中止当前 Agent 轮次 */
let stopHandler: ((sessionId: number) => void) | null = null

/* 浮层锚定窗口（主窗口）：注入后按会话区域右上角定位并作为子窗口 */
let anchorWindowProvider: (() => BrowserWindow | null) | null = null

/* 定位序号：丢弃过期的异步定位结果 */
let positionSeq = 0

/* 正在操控桌面的会话集合与各自延迟收起定时器 */
const activeSessions = new Set<number>()
const hideTimers = new Map<number, ReturnType<typeof setTimeout>>()

/* 浮层窗口与事件绑定状态 */
let overlayWindow: BrowserWindow | null = null
let overlayReady = false
let pendingShow = false
let registeredShortcut: string | null = null
/* 最近一次实际显示时刻（用于最短展示时长，0 表示当前未展示） */
let shownAt = 0

/* 浮层菜单定位矩形 */
interface OverlayRect {
  left: number
  top: number
  right: number
  bottom: number
}

/* 注册停止回调（应用启动时调用一次） */
export function setComputerOverlayStopHandler(handler: (sessionId: number) => void): void {
  stopHandler = handler
}

/* 注入浮层锚定窗口（主窗口）：用于作为子窗口并定位到会话区域右上角 */
export function setComputerOverlayAnchorWindowProvider(
  provider: () => BrowserWindow | null
): void {
  anchorWindowProvider = provider
}

/* HTML 转义（浮层内联文案来自 i18n 词条） */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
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

/* 注册急停快捷键并返回实际生效的展示文本 */
function registerEmergencyShortcut(): string {
  if (registeredShortcut) {
    return shortcutLabel(registeredShortcut)
  }
  for (const accelerator of SHORTCUT_CANDIDATES) {
    const registered = globalShortcut.register(accelerator, () => {
      triggerStop()
    })
    if (registered) {
      registeredShortcut = accelerator
      return shortcutLabel(accelerator)
    }
  }
  return ''
}

/* 注销急停快捷键 */
function unregisterEmergencyShortcut(): void {
  if (!registeredShortcut) {
    return
  }
  globalShortcut.unregister(registeredShortcut)
  registeredShortcut = null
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
}

/* 触发紧急停止：中止全部正在操控桌面的会话并立即收起浮层 */
function triggerStop(): void {
  const sessions = [...activeSessions]
  clearAllSessions()
  hideOverlayWindow()
  for (const sessionId of sessions) {
    stopHandler?.(sessionId)
  }
}

/* 点击浮层按钮触发停止（锚点导航被拦截后转交主进程） */
function bindOverlayEvents(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    event.preventDefault()
    if (url.startsWith('xxl-desk-computer-stop://')) {
      triggerStop()
    }
  })
  window.on('closed', () => {
    if (overlayWindow === window) {
      overlayWindow = null
      overlayReady = false
      pendingShow = false
      clearAllSessions()
      unregisterEmergencyShortcut()
    }
  })
}

/* 构造浮层 HTML：顶部紧凑条，含停止按钮与快捷键提示 */
function buildOverlayHtml(shortcut: string): string {
  const title = escapeHtml(t('computer.overlay.title'))
  const stop = escapeHtml(t('computer.overlay.stop'))
  const hintText = shortcut
    ? escapeHtml(t('computer.overlay.shortcut', [shortcut]))
    : escapeHtml(t('computer.overlay.shortcutEmpty'))
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: transparent;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    user-select: none;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    margin: 4px 6px;
    padding: 0 10px 0 14px;
    border-radius: 20px;
    background: rgba(24, 24, 28, 0.94);
    color: #f5f5f7;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
    font-size: 12px;
    box-sizing: border-box;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #ff453a;
    flex: 0 0 auto;
    animation: pulse 1.4s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  .title {
    flex: 1 1 auto;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .stop {
    flex: 0 0 auto;
    padding: 4px 10px;
    border-radius: 12px;
    background: #ff453a;
    color: #fff;
    text-decoration: none;
    font-weight: 600;
    cursor: pointer;
  }
  .hint {
    flex: 0 0 auto;
    color: rgba(245, 245, 247, 0.62);
    white-space: nowrap;
  }
</style>
</head>
<body>
  <div class="bar">
    <span class="dot"></span>
    <span class="title">${title}</span>
    <a class="stop" href="xxl-desk-computer-stop://stop">${stop}</a>
    <span class="hint">${hintText}</span>
  </div>
</body>
</html>`
}

/* 读取锚定窗口当前可见会话区域（.chat-content）的视口矩形；读不到返回 null */
async function queryChatRegionRect(anchor: BrowserWindow): Promise<OverlayRect | null> {
  const script = `(() => {
    const nodes = Array.from(document.querySelectorAll('.chat-content'))
    for (const node of nodes) {
      const style = window.getComputedStyle(node)
      const rect = node.getBoundingClientRect()
      if (rect.width < 120 || rect.height < 120) continue
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
    }
    return null
  })()`
  try {
    const result = await Promise.race([
      anchor.webContents.executeJavaScript(script, true),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 300))
    ])
    if (
      result &&
      typeof result === 'object' &&
      typeof result.left === 'number' &&
      typeof result.top === 'number' &&
      typeof result.right === 'number' &&
      typeof result.bottom === 'number'
    ) {
      return result as OverlayRect
    }
  } catch {
    /* 读取失败退回窗口右上角 */
  }
  return null
}

/*
 * 计算浮层边界：
 *   - 注入锚定窗口但窗口不可见 / 最小化时返回 null（不显示，避免穿透其它软件）；
 *   - 优先会话区域右上角，其次主窗口右上角；未注入锚定时退回主屏右上角。
 */
async function resolveOverlayBounds(): Promise<Electron.Rectangle | null> {
  const hasAnchorProvider = anchorWindowProvider !== null
  const anchor = anchorWindowProvider?.() ?? null
  let x: number
  let y: number
  let area = screen.getPrimaryDisplay().workArea
  if (hasAnchorProvider) {
    if (!anchor || anchor.isDestroyed() || !anchor.isVisible() || anchor.isMinimized()) {
      return null
    }
    const windowBounds = anchor.getBounds()
    const contentBounds = anchor.getContentBounds()
    area = screen.getDisplayMatching(windowBounds).workArea
    const chatRect = await queryChatRegionRect(anchor)
    if (chatRect) {
      x = contentBounds.x + Math.round(chatRect.right) - OVERLAY_WIDTH - 12
      y = contentBounds.y + Math.round(chatRect.top) + 12
    } else {
      x = contentBounds.x + contentBounds.width - OVERLAY_WIDTH - 16
      y = contentBounds.y + 50
    }
  } else {
    x = area.x + area.width - OVERLAY_WIDTH - 16
    y = area.y + 16
  }
  /* 限制在所属显示器工作区内，避免窗口贴边或跨屏时浮层越界 */
  x = Math.max(area.x + 8, Math.min(x, area.x + area.width - OVERLAY_WIDTH - 8))
  y = Math.max(area.y + 8, Math.min(y, area.y + area.height - OVERLAY_HEIGHT - 8))
  return { x, y, width: OVERLAY_WIDTH, height: OVERLAY_HEIGHT }
}

/* 锚定主窗口当前是否可展示（未注入锚定时允许主屏兜底） */
function canShowOverlay(): boolean {
  if (!anchorWindowProvider) {
    return true
  }
  const anchor = anchorWindowProvider()
  return !!anchor && !anchor.isDestroyed() && anchor.isVisible() && !anchor.isMinimized()
}

/* 定位并展示浮层（异步读取会话区域，最新一次定位才生效） */
async function presentOverlay(window: BrowserWindow): Promise<void> {
  positionSeq += 1
  const seq = positionSeq
  const bounds = await resolveOverlayBounds()
  if (seq !== positionSeq || window.isDestroyed() || overlayWindow !== window) {
    return
  }
  if (activeSessions.size === 0) {
    return
  }
  if (!bounds) {
    if (window.isVisible()) {
      window.hide()
    }
    shownAt = 0
    return
  }
  window.setBounds(bounds)
  if (!window.isVisible()) {
    window.showInactive()
    if (shownAt === 0) {
      shownAt = Date.now()
    }
  }
}

/* 创建浮层窗口并加载内容 */
function ensureOverlayWindow(): BrowserWindow {
  const shortcut = registerEmergencyShortcut()
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    return overlayWindow
  }
  const window = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    /* 不置顶、不跨工作区显示：普通窗口跟随应用层级，不穿透覆盖其它软件 */
    alwaysOnTop: false,
    show: false,
    hasShadow: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false
    }
  })
  bindOverlayEvents(window)
  overlayWindow = window
  overlayReady = false
  void window
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildOverlayHtml(shortcut))}`)
    .then(() => {
      if (overlayWindow !== window || window.isDestroyed()) {
        return
      }
      overlayReady = true
      if (pendingShow && activeSessions.size > 0) {
        pendingShow = false
        void presentOverlay(window)
      }
    })
  return window
}

/* 收起浮层并注销快捷键 */
function hideOverlayWindow(): void {
  pendingShow = false
  shownAt = 0
  unregisterEmergencyShortcut()
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.hide()
  }
}

/* 尝试收起会话浮层：等待加载完成与最短展示时长，避免首次加载慢或动作过快导致看不到 */
function attemptHideSession(sessionId: number): void {
  if (!activeSessions.has(sessionId)) {
    return
  }
  if (!canShowOverlay()) {
    hideTimers.delete(sessionId)
    activeSessions.delete(sessionId)
    if (activeSessions.size === 0) {
      hideOverlayWindow()
    }
    return
  }
  const window = overlayWindow
  const visible = !!window && !window.isDestroyed() && window.isVisible()
  if (!overlayReady || !visible) {
    /* 仍在加载或尚未完成定位展示：稍后再检查，保证真正展示至少最短时长 */
    hideTimers.set(
      sessionId,
      setTimeout(() => attemptHideSession(sessionId), 100)
    )
    return
  }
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
  if (activeSessions.size === 0) {
    hideOverlayWindow()
  }
}

/* 工具开始操作：只对会改变界面的动作展示浮层 */
export function beginComputerAction(sessionId: number, actionType: string): void {
  if (READ_ONLY_ACTIONS.has(actionType)) {
    return
  }
  clearHideTimer(sessionId)
  activeSessions.add(sessionId)
  const window = ensureOverlayWindow()
  if (window.isDestroyed()) {
    return
  }
  if (overlayReady) {
    void presentOverlay(window)
  } else {
    pendingShow = true
  }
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
  if (activeSessions.size === 0) {
    hideOverlayWindow()
  }
}

/* 立即收起全部浮层（运行时进程退出等场景） */
export function hideAllComputerOverlays(): void {
  clearAllSessions()
  hideOverlayWindow()
}

/* 释放浮层资源（应用退出时调用） */
export function disposeComputerOverlay(): void {
  clearAllSessions()
  hideOverlayWindow()
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy()
  }
  overlayWindow = null
  overlayReady = false
  stopHandler = null
  anchorWindowProvider = null
  positionSeq += 1
}
