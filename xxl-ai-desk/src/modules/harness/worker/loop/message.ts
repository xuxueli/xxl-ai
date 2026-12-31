/*
 * Loop 运行时消息操作：终止备注、运行时注入标记、用户提问检测与工具结果文本。
 *
 * @author xuxueli 2026-11-29
 */

import type { Agent } from '@earendil-works/pi-agent-core'
import { contentBlocks } from '../../shared/content/history'
import { contextTokensOfUsage, type UsageLike } from '@modules/common/shared/model'
import type { MessageSource } from '../../shared/session'

/* 运行期消息的最小结构 */
export interface RuntimeMessage {
  role?: string
  content?: unknown
  usage?: UsageLike
  stopReason?: string
  errorMessage?: string
  timestamp?: number
  source?: MessageSource
}

/* 助手消息的上下文用量：非助手消息返回 0 */
export function contextTokensOf(message: unknown): number {
  const item = message as RuntimeMessage
  return item?.role === 'assistant' ? contextTokensOfUsage(item.usage) : 0
}

/* 原始用户提问是否已进入上下文（请求失败后判断是否需要重发）；fromIndex 限定本轮起点 */
export function hasUserText(agent: Agent, text: string, fromIndex = 0): boolean {
  const messages = agent.state.messages as RuntimeMessage[]
  for (let index = Math.max(0, fromIndex); index < messages.length; index += 1) {
    const message = messages[index]
    if (
      message.role === 'user' &&
      contentBlocks(message).some(
        (block) =>
          (block as { type?: string; text?: string }).type === 'text' &&
          (block as { text?: string }).text === text
      )
    ) {
      return true
    }
  }
  return false
}

/* 标记本轮新增的运行时注入提示：按新增位置定位，避免依赖提示文本匹配 */
export function markRuntimePrompt(agent: Agent, fromIndex: number, source: MessageSource): void {
  const messages = agent.state.messages as RuntimeMessage[]
  for (let index = fromIndex; index < messages.length; index += 1) {
    if (messages[index].role === 'user') {
      messages[index].source = source
      return
    }
  }
}

/* 用户终止：在当前助手消息或新消息中写入终止备注 */
export function appendAbortNote(agent: Agent, start: number, note: string): void {
  const hasNewAssistant = (agent.state.messages as RuntimeMessage[])
    .slice(start)
    .some((message) => message.role === 'assistant')
  appendAssistantNote(agent, note, hasNewAssistant, 'aborted')
}

/* 从指定下标起最后一条助手消息：用于本轮 / 本次请求的正文判定 */
export function lastAssistantSince(agent: Agent, start: number): RuntimeMessage | undefined {
  const messages = agent.state.messages as RuntimeMessage[]
  for (let index = messages.length - 1; index >= start; index -= 1) {
    if (messages[index].role === 'assistant') {
      return messages[index]
    }
  }
  return undefined
}

/* 最后一轮助手消息 */
export function lastAssistant(agent: Agent): RuntimeMessage | undefined {
  return lastAssistantSince(agent, 0)
}

/* 助手消息的纯文本正文：判断已输出内容，避免中断后重复请求 */
export function assistantTextOf(message: RuntimeMessage | undefined): string {
  if (!message) {
    return ''
  }
  return contentBlocks(message)
    .map((block) => {
      const part = block as { type?: string; text?: string }
      return part.type === 'text' ? (part.text ?? '') : ''
    })
    .join('')
}

/* 在正文追加一条系统备注；appendToLast=true 时并入最后一条助手消息 */
export function appendAssistantNote(
  agent: Agent,
  note: string,
  appendToLast: boolean,
  stopReason: 'stop' | 'aborted' | 'error' = 'stop'
): void {
  const messages = agent.state.messages as RuntimeMessage[]
  if (appendToLast) {
    const last = lastAssistant(agent)
    if (last && Array.isArray(last.content)) {
      last.content.push({ type: 'text', text: note, error: true })
      /* 备注即本轮终态：同步 stopReason，保证落库状态与界面一致 */
      if (stopReason !== 'stop') {
        last.stopReason = stopReason
      }
      return
    }
  }
  messages.push({
    role: 'assistant',
    content: [{ type: 'text', text: note, error: true }],
    stopReason,
    timestamp: Date.now()
  })
}

/* 汇总工具结果为纯文本（仅取文本内容块，供 UI 展开查看） */
export function toolResultText(result: unknown): string {
  const content = (result as { content?: unknown })?.content
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') {
          return part
        }
        return (part as { type?: string; text?: string }).type === 'text'
          ? ((part as { text?: string }).text ?? '')
          : ''
      })
      .filter((item) => item !== '')
      .join('\n')
  }
  return ''
}
