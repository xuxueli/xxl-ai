/*
 * 长期记忆表结构：独立于项目表，只保存已生成或已编辑的记忆记录。
 * @author xuxueli 2026-12-05
 */

import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

export const memoryTable = sqliteTable('desk_memory', {
  projectId: integer('project_id').primaryKey(), /* 项目主键（每个项目一条记忆） */
  content: text('content').notNull().default(''), /* 记忆正文（Markdown，≤3000 字符） */
  lastMessageTime: text('last_message_time').notNull().default(''), /* 上次生成纳入的最后一条消息时间（项目级游标） */
  updateTime: text('update_time').notNull().default('') /* 记忆更新时间（ISO，生成或手动编辑） */
})
