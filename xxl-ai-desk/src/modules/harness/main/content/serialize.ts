/*
 * 上下文历史装配与消息落库序列化：
 *   - 归一化历史消息（剔除 system 与非法 content）；
 *   - 运行时消息 → 可落库行（data 保存 Pi 原始 JSON，content 只保留正文预览）；
 *   - 历史裁剪复用 shared/content/history 的统一窗口规则。
 *
 * @author xuxueli 2026-11-29
 */

import type { MessageSource } from '../../shared/session'
import type { HarnessStoredMessage, HarnessTurnMessage } from '../../shared/ports'
import { trimHistory } from '../../shared/content/history'

/* 将 Agent 消息内容归一化为纯正文（用于落库预览与记忆转录）：只保留 text 块 */
export function contentToText(message: unknown): string {
  const content = (message as { content?: unknown })?.content
  if (!Array.isArray(content)) {
    return ''
  }
  return content
    .map((part) => {
      const block = part as { type?: string; text?: string }
      /* thinking / toolCall / toolResult 不进入正文，避免思考与工具参数落库 */
      return block.type === 'text' ? (block.text ?? '') : ''
    })
    .join('')
}

/* 归一化历史消息：剔除 system 与非数组 content（thinking 由 history 窗口统一处理） */
export function normalizeHistoryMessage(raw: unknown): { role?: string; content?: unknown } | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  /* requestTrace 只用于会话轨迹展示，不进入模型历史 */
  const rest = { ...(raw as Record<string, unknown>) }
  delete rest.requestTrace
  const message = rest as { role?: string; content?: unknown }
  if (!message.role || message.role === 'system' || !Array.isArray(message.content)) {
    return null
  }
  return message
}

/*
 * 消息展示时间：助手消息的 timestamp 是请求开始时刻，需叠加时长得到回复完成时刻；
 * 其余消息（用户 / 工具结果）timestamp 即自身产生时刻。
 */
export function messageDisplayTime(message: unknown): number | undefined {
  const item = message as { timestamp?: number; durationMs?: number }
  if (typeof item.timestamp !== 'number') {
    return undefined
  }
  return item.timestamp + (typeof item.durationMs === 'number' ? item.durationMs : 0)
}

/*
 * 运行时消息 → 落库行：data 保存 Pi 原始消息 JSON，content 只保留正文预览。
 * skipPrompt=true 时跳过本轮原始提问（主进程在发送时已单独落库）。
 */
export function serializeRuntimeMessages(
  messages: unknown[],
  skipPrompt: boolean
): HarnessTurnMessage[] {
  const list =
    skipPrompt && (messages[0] as { role?: string } | undefined)?.role === 'user'
      ? messages.slice(1)
      : messages
  return list
    .filter((message) => (message as { role?: string }).role !== 'system')
    .map((message) => {
      const role = (message as { role?: string }).role ?? ''
      const content = contentToText(message)
      /* 来源只做持久化字段，不写回 Agent 原始消息 JSON */
      const { source: sourceFlag, ...raw } = message as {
        role?: string
        source?: MessageSource
      } & Record<string, unknown>
      return {
        role,
        content,
        data: JSON.stringify(raw),
        timestamp: messageDisplayTime(raw),
        source: sourceFlag ?? null
      }
    })
}

/* 已持久化消息 → 历史入口（解析失败的历史行直接丢弃） */
export function historyEntriesOf(rows: HarnessStoredMessage[]): Array<{
  message: { role?: string; content?: unknown } | null
  source: MessageSource | null
}> {
  return rows.map((row) => ({
    message: (() => {
      try {
        return normalizeHistoryMessage(JSON.parse(row.data))
      } catch {
        return null
      }
    })(),
    source: row.source
  }))
}

/* 装配交给模型的历史：有摘要时保留摘要后的全部增量，否则按窗口裁剪 */
export function buildHistory(
  rows: HarnessStoredMessage[],
  language: string,
  hasSummary: boolean
): unknown[] {
  return trimHistory(historyEntriesOf(rows), language, hasSummary)
}
