/*
 * Bot 主进程 ⇄ Bot Worker 协议：流式对话、一次补全与中止。
 * @author xuxueli 2026-12-13
 */

import type { ReasoningLevel } from '@modules/common/shared/model'
import type { ProviderModelConfig } from '@modules/harness/shared'

/* 模型返回的工具调用：arguments 已由 Pi 解析为 JSON 对象 */
export interface BotToolCall {
  id: string
  name: string
  arguments: Record<string, unknown>
  argumentsError?: string
}

/* 对话上下文消息：用户 / 助手（可带工具调用） / 工具结果 */
export type BotChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: BotToolCall[] }
  | { role: 'tool'; toolCallId: string; toolName: string; content: string; isError?: boolean }

/* 流式对话入参 */
export interface BotChatInput {
  requestId: string
  provider: ProviderModelConfig
  modelId: string
  reasoningLevel: ReasoningLevel
  systemPrompt: string
  messages: BotChatMessage[]
  language: 'zh' | 'en'
  temperature?: number
  maxTokens?: number
  timeoutMs?: number
}

/* 一次补全入参（记忆 / 规划 / 验收） */
export interface BotGenerateInput {
  requestId: string
  provider: ProviderModelConfig
  modelId: string
  reasoningLevel: ReasoningLevel
  systemPrompt: string
  userContent: string
  language: 'zh' | 'en'
  temperature?: number
  maxTokens?: number
  timeoutMs?: number
}

/* 主进程 → Worker */
export type BotWorkerRequest =
  | { type: 'chat'; input: BotChatInput }
  | { type: 'generate'; input: BotGenerateInput }
  | { type: 'abort'; requestId: string }
  | { type: 'shutdown' }

/* Worker → 主进程 */
export type BotWorkerMessage =
  | { type: 'delta'; requestId: string; text: string }
  | { type: 'done'; requestId: string; content: string; toolCalls?: BotToolCall[] }
  | { type: 'error'; requestId: string; message: string }
  | { type: 'aborted'; requestId: string; content?: string }
