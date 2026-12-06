/**
 * 对话 SSE 事件类型：与后端 ChatStreamEventEnum 一一对应。
 * 事件名只在解析层出现，统一由此枚举提供，禁止在各处散落字面量。
 */

export const CHAT_STREAM_EVENT = {
  STREAM: 'stream',
  THINKING: 'thinking',
  MESSAGE: 'message',
  NOTICE: 'notice',
  TOOL: 'tool',
  RETRY: 'retry',
  SESSION: 'session',
  PING: 'ping',
  DONE: 'done',
  ERROR: 'error'
} as const

/** SSE 事件类型（后端新增事件时同步补充） */
export type ChatStreamEvent = (typeof CHAT_STREAM_EVENT)[keyof typeof CHAT_STREAM_EVENT]
