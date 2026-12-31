/*
 * browser 模块主进程公共出口。
 * @author xuxueli 2026-11-07
 */

export { cancelBrowserActionsOf, disposeBrowserActions, requestBrowserAction } from './browserBridge'
export { applyWebviewCompatibility } from './compat'
export { applyWebviewPermissionPolicy } from './permissionPolicy'
export { bindBrowserShortcut } from './shortcut'
export { uploadBrowserFiles } from './upload'
