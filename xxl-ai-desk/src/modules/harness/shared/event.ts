/*
 * Harness 对话事件：主进程下发给渲染层的流式 / 状态事件。
 *
 * @author xuxueli 2026-11-29
 */

import type { SessionStatus } from './session'
import type { ToolSource } from './protocol'

export interface ChatEvent {
  sessionId: number
  type:
    | 'turn-start'
    | 'delta'
    | 'thinking'
    | 'tool_start'
    | 'tool_end'
    | 'usage'
    | 'notice'
    | 'status'
    | 'error'
    | 'done'
    | 'aborted'
  userText?: string
  startedAt?: number
  text?: string
  toolName?: string
  toolSource?: ToolSource
  toolLabel?: string
  toolCallId?: string
  args?: unknown
  result?: string
  details?: unknown
  durationMs?: number
  isError?: boolean
  used?: number
  window?: number
  systemTokens?: number
  toolTokens?: number
  messageTokens?: number
  message?: string
  status?: SessionStatus
}
