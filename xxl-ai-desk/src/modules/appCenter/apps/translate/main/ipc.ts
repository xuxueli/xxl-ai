/*
 * 翻译应用 IPC 注册：设置、发起翻译与中止。
 * @author xuxueli 2026-12-19
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { TRANSLATE_IPC, type TranslateRunInput, type TranslateSettingsPatch } from '../shared'
import { getTranslateSettings, saveTranslateSettings } from './settingsService'
import { startTranslate, stopTranslate } from './translateService'

export function registerTranslateIpc(ipc: IpcContext): void {
  ipc.handle(TRANSLATE_IPC.getSettings, () => getTranslateSettings())
  ipc.handle(TRANSLATE_IPC.saveSettings, (_event, patch: TranslateSettingsPatch) =>
    saveTranslateSettings(patch)
  )
  ipc.handle(TRANSLATE_IPC.run, (_event, input: TranslateRunInput) =>
    startTranslate(input, (streamEvent) => ipc.send(TRANSLATE_IPC.event, streamEvent))
  )
  ipc.handle(TRANSLATE_IPC.abort, (_event, requestId: string) => {
    stopTranslate(requestId)
  })
}
