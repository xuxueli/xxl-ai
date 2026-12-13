/*
 * Harness 事件契约：运行时进程事件、主进程下发事件与工具来源。
 *   - HostEvent：运行时进程 → 主进程；
 *   - ChatEvent：主进程 → 渲染层，复用 HostEvent 并补充生命周期事件；
 *   - 单向依赖，避免与运行时协议互相引用。
 *
 * @author xuxueli 2026-11-29
 */

import type { SessionStatus } from './session'

/* 工具来源：内置工具 / MCP 工具 / 知识库检索，供事件、落库与界面按类型区分 */
export type ToolSource = 'builtin' | 'mcp' | 'rag'

/* 运行时进程向主进程推送的对话流式事件 */
export type HostEvent =
  | { type: 'delta'; text: string } /* 增量文本 */
  | { type: 'thinking'; text: string } /* 思考文本 */
  | { type: 'tool_start'; toolCallId: string; toolName: string; toolSource: ToolSource; toolLabel?: string; args: unknown } /* 工具开始（toolSource 区分内置 / MCP / 知识库检索，toolLabel 为工具展示名） */
  | { type: 'tool_end'; toolCallId: string; toolName: string; isError: boolean; result?: string; details?: unknown; durationMs?: number } /* 工具结束 */
  | { type: 'usage'; used: number; window: number; systemTokens?: number; toolTokens?: number; messageTokens?: number } /* 上下文用量（每次模型响应结束后回传；分项为估算值） */
  | { type: 'checkpoint'; messages: unknown[] } /* 本轮已完成消息快照（每条消息结束时回传，供主进程增量落库） */
  | { type: 'notice'; message: string; status?: 'success' | 'aborted' | 'error' } /* 运行提示（非致命或终止；继续执行或结束） */
  | { type: 'retry'; message: string } /* 失败重试提示（继续执行） */
  | { type: 'done' } /* 本轮完成 */
  | { type: 'error'; message: string } /* 出错（结束） */

/* 主进程生成的会话生命周期事件 */
type ChatLifecycleEvent =
  | { type: 'turn-start'; userText: string; startedAt: number }
  | { type: 'status'; status: SessionStatus }
  | { type: 'aborted' }

/* 下发渲染层的对话事件：运行时事件 + 生命周期事件；checkpoint 仅供主进程落库，不下发 */
export type ChatEvent = { sessionId: number } & (
  | Exclude<HostEvent, { type: 'checkpoint' }>
  | ChatLifecycleEvent
)
