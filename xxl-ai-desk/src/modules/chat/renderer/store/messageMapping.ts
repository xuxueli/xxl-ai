/*
 * 会话消息映射：消息 + 执行事件 → UI 消息。
 *   - 唯一执行模型是 Step[]，本文件只做 Step → 时间线片段适配；
 *   - 思考 / 回答 / 工具 / 提示 / 错误按步骤顺序映射。
 * @author xuxueli 2026-12-05
 */

import { t } from '@modules/common/renderer/i18n'
import type { MessagePart, ToolCallState, UiMessage } from '@modules/chat/renderer/types'
import { buildMessageSteps } from '@modules/chat/renderer/utils/turnSteps'
import type { MessageStatus, SessionConversation, StepItem, StoredMessage, StoredMessageEvent } from '@modules/chat/shared'

/* 生成工具调用兜底 id */
export function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/* 生成流式期间本地消息 id */
let localMessageSeq = 0
export function nextLocalMessageId(): number {
  localMessageSeq -= 1
  return localMessageSeq
}

/* ISO → 毫秒 */
function toTimestamp(iso: string): number | undefined {
  const value = Date.parse(iso)
  return Number.isFinite(value) ? value : undefined
}

/* 向助手消息追加片段 */
export function appendPart(message: UiMessage, part: MessagePart): void {
  if (part.type === 'thinking' || part.type === 'text') {
    const last = message.parts[message.parts.length - 1]
    if (last && last.type === part.type) {
      const sameError =
        last.type !== 'text' ||
        part.type !== 'text' ||
        Boolean(last.error) === Boolean(part.error)
      const sameScope =
        last.type !== 'text' ||
        part.type !== 'text' ||
        Boolean(last.processOnly) === Boolean(part.processOnly)
      const sameRetry =
        last.type !== 'text' ||
        part.type !== 'text' ||
        Boolean(last.retry) === Boolean(part.retry)
      /* 重试提示是独立事件：逐条成段展示，不能与上一条拼接成一行 */
      const retryPart = part.type === 'text' && part.retry
      if (sameError && sameScope && sameRetry && !retryPart) {
        last.text += part.text
        return
      }
    }
  }
  message.parts.push(part)
}

/* 回填助手消息正文：只拼接最终正文，processOnly 事件片段不进入消息内容 */
export function refreshContent(message: UiMessage): void {
  message.content = message.parts
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text' && !part.processOnly)
    .map((part) => part.text)
    .join('\n\n')
}

/* 标记失败消息最后一段正文 */
function markFailedPart(message: UiMessage): void {
  for (let index = message.parts.length - 1; index >= 0; index -= 1) {
    const part = message.parts[index]
    if (part.type === 'text') {
      part.error = true
      return
    }
  }
  appendPart(message, { type: 'text', text: t('runtime.thinkingOnlyNote'), error: true })
}

/* 工具事件状态 → UI 状态 */
function toolStatus(item: StepItem): ToolCallState['status'] {
  if (item.status === 'running') {
    return 'running'
  }
  return item.status === 'success' ? 'done' : 'error'
}

/* StepItem → 工具片段 */
function toolPart(item: StepItem): MessagePart {
  return {
    type: 'tool',
    tool: {
      id: item.id,
      name: item.toolName ?? 'tool',
      source: item.source,
      toolLabel: item.toolLabel,
      status: toolStatus(item),
      args: item.args,
      result: item.result,
      details: item.details,
      durationMs: item.durationMs,
      startedAt: item.startedAt,
      endedAt: item.endedAt
    }
  }
}

/* 助手消息基础壳：保留落库记录供展开过程时补载事件 */
function baseAssistant(record: StoredMessage): UiMessage {
  const running = record.status === 'running'
  return {
    id: record.id,
    role: 'assistant',
    content: '',
    parts: [],
    attachments: [],
    addTime: record.addTime,
    startedAt: toTimestamp(record.startedAt),
    endedAt: running ? undefined : toTimestamp(record.endedAt),
    status: running ? '' : (record.status as MessageStatus | ''),
    pending: running,
    record
  }
}

/* 运行时异常备注文案集合：正文恰好只包含备注时按错误文案着色 */
function isRuntimeNote(text: string): boolean {
  const value = text.trim()
  return [
    t('runtime.abortNote'),
    t('runtime.interruptedNote'),
    t('runtime.truncatedNote'),
    t('runtime.thinkingOnlyNote')
  ].includes(value)
}

/* 追加助手最终正文：只使用消息自身内容，事件正文不参与拼接 */
function appendFinalContent(message: UiMessage, record: StoredMessage): void {
  if (record.content) {
    appendPart(message, {
      type: 'text',
      text: record.content,
      error: record.status === 'error' || record.status === 'truncated' || isRuntimeNote(record.content)
    })
  } else if (
    record.error &&
    (record.status === 'error' || record.status === 'truncated')
  ) {
    /* 失败但无最终正文：直接把错误信息作为终态正文，避免只剩无内容提示 */
    appendPart(message, { type: 'text', text: record.error, error: true })
  }
  refreshContent(message)
  if (record.status === 'error' || record.status === 'truncated') {
    markFailedPart(message)
  } else if (record.status === 'aborted' && message.parts.length === 0) {
    appendPart(message, { type: 'text', text: t('runtime.abortNote'), error: true })
  }
}

/* 仅正文的助手消息：进入会话时只加载正文，执行过程展开时再异步补载 */
function mapAssistantBody(record: StoredMessage): UiMessage {
  const message = baseAssistant(record)
  appendFinalContent(message, record)
  message.processLoaded = false
  return message
}

/* 单个助手消息 → UI 消息（正文 + 执行步骤） */
export function mapAssistantEvents(
  record: StoredMessage,
  events: StoredMessageEvent[]
): UiMessage {
  const message = baseAssistant(record)
  message.processLoaded = true
  const steps = buildMessageSteps(record, events)
  /* 最后一条事件正文由 record.content 提供，避免与最终正文重复 */
  let lastAnswerId = ''
  for (const step of steps) {
    for (const item of step.items) {
      if (item.kind === 'answer') lastAnswerId = item.id
    }
  }
  for (const step of steps) {
    for (const item of step.items) {
      if (item.kind === 'thinking' && item.result) {
        appendPart(message, { type: 'thinking', text: item.result })
        continue
      }
      /* 事件正文属于执行过程：展开时展示，最终正文只取 record.content */
      if (item.kind === 'answer') {
        if (!item.result) continue
        /*
         * 最后一个模型步骤正文即最终正文（record.content 已包含失败 / 中断时追加的备注），
         * 过程区不再重复展示，避免终态错误提示同时出现在过程与正文。
         */
        if (item.id === lastAnswerId && record.content) {
          continue
        }
        appendPart(message, { type: 'text', text: item.result, processOnly: true })
        continue
      }
      if (item.kind === 'notice' || item.kind === 'retry' || item.kind === 'error') {
        /* 错误是消息终态，正文由 record.content / record.error 展示；中止提示同样归入正文 */
        if (item.kind === 'error' || (item.kind === 'notice' && item.status === 'aborted')) {
          continue
        }
        if (item.result) {
          appendPart(message, {
            type: 'text',
            text: item.result,
            error: item.status === 'error',
            retry: item.kind === 'retry',
            processOnly: true
          })
        }
        continue
      }
      if (item.kind === 'unknownTool' || item.toolName || item.source) {
        message.parts.push(toolPart(item))
      }
    }
  }
  appendFinalContent(message, record)
  return message
}

/* 会话正文消息 → UI 消息：不加载执行事件，过程步骤按需异步补载 */
export function mapConversation(data: SessionConversation): UiMessage[] {
  const result: UiMessage[] = []
  for (const record of data.messages) {
    if (!record.visible) {
      continue
    }
    if (record.role === 'user') {
      result.push({
        id: record.id,
        role: 'user',
        content: record.content,
        parts: [],
        attachments: record.attachments,
        addTime: record.addTime
      })
      continue
    }
    if (record.role === 'assistant') {
      result.push(mapAssistantBody(record))
    }
  }
  return result
}
