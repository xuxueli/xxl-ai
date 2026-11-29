/*
 * appCenter 模块渲染层公共出口。
 * @author xuxueli 2026-11-08
 */

export { useAppCenterStore } from './store'
export type { AppItem } from './store'
export { appSettingsOf, registerAppSettings } from './appSettings'
export { useAppActions } from './composables/useAppActions'
