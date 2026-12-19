/*
 * 翻译应用 preload API 契约。
 * @author xuxueli 2026-12-19
 */

import type {
  TranslateRunInput,
  TranslateSettings,
  TranslateSettingsPatch,
  TranslateStreamEvent
} from './contracts'

export interface TranslateApi {
  /* 读取翻译设置 */
  getSettings(): Promise<TranslateSettings>
  /* 保存翻译设置补丁 */
  saveSettings(patch: TranslateSettingsPatch): Promise<TranslateSettings>
  /* 发起翻译：流式结果经 onEvent 推送 */
  run(input: TranslateRunInput): Promise<{ requestId: string }>
  /* 中止指定翻译请求 */
  abort(requestId: string): Promise<void>
  /* 订阅流式事件 */
  onEvent(callback: (event: TranslateStreamEvent) => void): () => void
}
