/*
 * 翻译主进程 ⇄ Worker 协议：流式翻译与中止。
 * @author xuxueli 2026-12-19
 */

import type { ProviderModelConfig } from '@modules/harness/shared'

/* 单次翻译 Worker 入参 */
export interface TranslateWorkerInput {
  requestId: string
  provider: ProviderModelConfig
  modelId: string
  systemPrompt: string
  userText: string
  language: 'zh' | 'en'
  temperature: number
  maxTokens: number
  timeoutMs: number
}

/* 主进程 → Worker */
export type TranslateWorkerRequest =
  | { type: 'translate'; input: TranslateWorkerInput }
  | { type: 'abort'; requestId: string }
  | { type: 'shutdown' }

/* Worker → 主进程 */
export type TranslateWorkerMessage =
  | { type: 'delta'; requestId: string; text: string }
  | { type: 'done'; requestId: string; content: string }
  | { type: 'aborted'; requestId: string; content: string }
  | { type: 'error'; requestId: string; message: string }
