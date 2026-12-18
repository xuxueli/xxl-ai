/*
 * Bot 消息服务：对话读写、记忆游标统计与主动通知。
 * @author xuxueli 2026-12-13
 */

import { and, asc, count, desc, eq, gt, inArray } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import {
  BOT_EVENT,
  parseBotEvents,
  type BotEvent,
  type BotEventType,
  type BotMessageDTO,
  type BotMessageRole,
  type BotMessageStatus
} from '../shared/contracts'
import { botMessageTable } from './schema'

type BotMessageRow = typeof botMessageTable.$inferSelect

/* 行 → DTO */
function toMessageDTO(row: BotMessageRow): BotMessageDTO {
  return {
    id: row.id,
    role: row.role as BotMessageRole,
    status: row.status as BotMessageStatus,
    content: row.content,
    error: row.error,
    events: parseBotEvents(row.eventsJson),
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 最近消息（按 id 正序） */
export function listMessages(limit = 200): BotMessageDTO[] {
  const size = Math.min(Math.max(Math.trunc(limit) || 200, 1), 500)
  const rows = getDb()
    .select()
    .from(botMessageTable)
    .orderBy(desc(botMessageTable.id))
    .limit(size)
    .all()
  return rows.reverse().map(toMessageDTO)
}

/* 游标之后的用户 / Bot 消息（通知不进入模型上下文） */
export function listMessagesAfter(afterId: number, limit = 200): BotMessageDTO[] {
  const size = Math.min(Math.max(Math.trunc(limit) || 200, 1), 500)
  return getDb()
    .select()
    .from(botMessageTable)
    .where(
      and(
        gt(botMessageTable.id, afterId),
        inArray(botMessageTable.role, ['user', 'bot'])
      )
    )
    .orderBy(asc(botMessageTable.id))
    .limit(size)
    .all()
    .map(toMessageDTO)
    /* 巡检同步消息不进入模型上下文：只保留用户消息与带 chat.reply 的对话回复 */
    .filter(
      (message) =>
        message.role === 'user' ||
        message.events.length === 0 ||
        message.events.some((event) => event.eventType === BOT_EVENT.chatReply)
    )
}

/* 游标之后的新消息数（只算用户 / Bot） */
export function countMessagesAfter(afterId: number): number {
  return (
    getDb()
      .select({ value: count() })
      .from(botMessageTable)
      .where(
        and(
          gt(botMessageTable.id, afterId),
          inArray(botMessageTable.role, ['user', 'bot'])
        )
      )
      .get()?.value ?? 0
  )
}

/* 单条消息 */
export function getMessage(id: number): BotMessageDTO | null {
  const row = getDb().select().from(botMessageTable).where(eq(botMessageTable.id, id)).get()
  return row ? toMessageDTO(row) : null
}

/* 插入消息 */
export function insertMessage(
  role: BotMessageRole,
  status: BotMessageStatus,
  content = '',
  error = '',
  events: BotEvent[] = []
): BotMessageDTO {
  const now = new Date().toISOString()
  const inserted = getDb()
    .insert(botMessageTable)
    .values({
      role,
      status,
      content,
      error,
      eventsJson: JSON.stringify(events),
      addTime: now,
      updateTime: now
    })
    .returning({ id: botMessageTable.id })
    .get()
  return {
    id: inserted.id,
    role,
    status,
    content,
    error,
    events,
    addTime: now,
    updateTime: now
  }
}

/* 更新消息 */
export function updateMessage(
  id: number,
  patch: {
    content?: string
    status?: BotMessageStatus
    error?: string
    /* 操作事件：整体覆盖写入 */
    events?: BotEvent[]
  }
): void {
  getDb()
    .update(botMessageTable)
    .set({
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.error !== undefined ? { error: patch.error } : {}),
      ...(patch.events !== undefined ? { eventsJson: JSON.stringify(patch.events) } : {}),
      updateTime: new Date().toISOString()
    })
    .where(eq(botMessageTable.id, id))
    .run()
}

/* 删除消息 */
export function deleteMessages(ids: number[]): void {
  const list = ids.map((id) => Number(id)).filter((id) => id > 0)
  if (list.length === 0) {
    return
  }
  getDb().delete(botMessageTable).where(inArray(botMessageTable.id, list)).run()
}

/* 清空 Bot 对话（不影响任务与长期记忆） */
export function clearMessages(): void {
  getDb().delete(botMessageTable).run()
}

/* 主动通知：任务进展 / 阻塞 / 完成 */
export function appendNotice(content: string): BotMessageDTO {
  return insertMessage('notice', 'success', content)
}

/* 追加一条任务同步消息：一个事件 + 一条可直接展示的文案 */
export function appendOperation(
  eventType: BotEventType,
  eventValue: Record<string, unknown>,
  content: string
): BotMessageDTO {
  const event: BotEvent = {
    seq: 1,
    eventType,
    eventValue: JSON.stringify(eventValue),
    at: new Date().toISOString()
  }
  return insertMessage('bot', 'success', content, '', [event])
}

/*
 * 追加一条对话正文消息：带 chat.reply 进入模型历史，
 * 同时挂载完成任务等关键操作事件，供 UI 与观测按需读取。
 */
export function appendChatReply(
  content: string,
  operations: Array<{ eventType: BotEventType; eventValue: Record<string, unknown> }>
): BotMessageDTO {
  const now = new Date().toISOString()
  const events: BotEvent[] = [
    { seq: 1, eventType: BOT_EVENT.chatReply, eventValue: '{}', at: now },
    ...operations.map((item, index) => ({
      seq: index + 2,
      eventType: item.eventType,
      eventValue: JSON.stringify(item.eventValue),
      at: now
    }))
  ]
  return insertMessage('bot', 'success', content, '', events)
}
