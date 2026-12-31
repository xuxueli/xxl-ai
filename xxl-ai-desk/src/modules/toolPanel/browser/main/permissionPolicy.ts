/*
 * 内嵌浏览器权限策略：webview guest 拒绝摄像头 / 麦克风 / 屏幕捕获，
 * 避免页面占用摄像头并在窗口弹出系统提示；其它权限保持 Electron 默认行为。
 *
 * @author xuxueli 2027-01-01
 */

import { session, type WebContents } from 'electron'

/* 判断是否属于需要拒绝的 webview 权限 */
function blockedWebPermission(contents: WebContents | null, permission: string): boolean {
  return (
    contents?.getType() === 'webview' &&
    (permission === 'media' || permission === 'display-capture')
  )
}

/* 应用默认会话的 webview 权限策略（应用启动时调用一次） */
export function applyWebviewPermissionPolicy(): void {
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
    callback(!blockedWebPermission(contents, permission))
  })
  session.defaultSession.setPermissionCheckHandler((contents, permission) =>
    !blockedWebPermission(contents, permission)
  )
}
