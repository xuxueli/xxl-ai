/*
 * 翻译应用 IPC 通道。
 * @author xuxueli 2026-12-19
 */

export const TRANSLATE_IPC = {
  getSettings: 'desk:translate:get-settings',
  saveSettings: 'desk:translate:save-settings',
  run: 'desk:translate:run',
  abort: 'desk:translate:abort',
  event: 'desk:translate:event'
} as const
