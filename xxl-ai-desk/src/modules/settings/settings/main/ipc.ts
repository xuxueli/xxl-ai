/*
 * 设置域 IPC 注册。
 * @author xuxueli 2026-11-07
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { registerLocalFileRoot } from '@modules/common/main/utils/localFileRoots'
import { getBrandingDir } from '@modules/common/main/config/paths'
import type { AppSettings, BrandingKind } from '../shared/contracts'
import { SETTINGS_IPC } from '../shared/ipc'
import { getSettings, saveSettings } from './settingsService'
import {
  getBrandingAssets,
  readBrandingLogoDataUrl,
  resetBranding,
  selectBranding
} from './brandingService'

export interface SettingsIpcHooks {
  /* 开发者模式关闭后的跨域清理（由组合根注入，避免设置域反向依赖会话域） */
  onDeveloperModeDisabled?: () => void
}

export function registerSettingsIpc(ipc: IpcContext, hooks: SettingsIpcHooks = {}): void {
  /* 品牌资源目录加入本地文件协议允许根 */
  registerLocalFileRoot('settings', () => getBrandingDir())
  ipc.handle(SETTINGS_IPC.get, () => getSettings())
  ipc.handle(SETTINGS_IPC.save, (_event, patch: Partial<AppSettings>) => {
    const saved = saveSettings(patch)
    if (patch?.developerMode === false) {
      hooks.onDeveloperModeDisabled?.()
    }
    return saved
  })
  ipc.handle(SETTINGS_IPC.getBranding, () => getBrandingAssets())
  ipc.handle(SETTINGS_IPC.selectBranding, (_event, kind: BrandingKind) => selectBranding(kind))
  ipc.handle(SETTINGS_IPC.resetBranding, (_event, kind: BrandingKind) => resetBranding(kind))
  ipc.handle(SETTINGS_IPC.readBrandingLogo, () => readBrandingLogoDataUrl())
}
