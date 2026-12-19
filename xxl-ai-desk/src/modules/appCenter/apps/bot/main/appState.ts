/*
 * Bot 应用启用状态：以应用中心 desk_app_setting 为唯一控制源。
 * @author xuxueli 2026-12-19
 */

import { getAppState } from '@modules/appCenter/appCenter/main'

/* Bot 应用是否已安装且启用 */
export function isBotEnabled(): boolean {
  const state = getAppState('bot')
  return state.installed && state.enabled
}
