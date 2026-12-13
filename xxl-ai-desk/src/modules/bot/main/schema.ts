/*
 * Bot 表结构：定义、对话消息、任务。
 * @author xuxueli 2026-12-13
 */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/* Bot 定义（全局单行） */
export const botTable = sqliteTable('desk_bot', {
  id: integer('id').primaryKey(),
  name: text('name').notNull().default(''),
  instruction: text('instruction').notNull().default(''),
  memory: text('memory').notNull().default(''),
  memoryLastMessageId: integer('memory_last_message_id').notNull().default(0),
  memoryConfigJson: text('memory_config_json').notNull().default(''),
  /* 任务巡检间隔（秒） */
  inspectionIntervalSeconds: integer('inspection_interval_seconds').notNull().default(30),
  providerId: integer('provider_id').notNull().default(0),
  modelId: text('model_id').notNull().default(''),
  reasoningLevel: text('reasoning_level').notNull().default('default'),
  projectBindingsJson: text('project_bindings_json').notNull().default('[]'),
  enabled: integer('enabled').notNull().default(1),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* Bot 对话消息 */
export const botMessageTable = sqliteTable('desk_bot_message', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  role: text('role').notNull().default('bot'),
  status: text('status').notNull().default('success'),
  content: text('content').notNull().default(''),
  error: text('error').notNull().default(''),
  /* 操作事件 JSON：记录消息对应的关键操作 */
  eventsJson: text('event_json').notNull().default('[]'),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* Bot 任务 */
export const botTaskTable = sqliteTable('desk_bot_task', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull().default(''),
  goal: text('goal').notNull().default(''),
  acceptance: text('acceptance').notNull().default(''),
  planJson: text('plan_json').notNull().default('[]'),
  progressJson: text('progress_json').notNull().default('[]'),
  /* 连续处理失败次数 */
  progressFailCount: integer('progress_fail_count').notNull().default(0),
  /* 连续重规划次数 */
  replanCount: integer('replan_count').notNull().default(0),
  status: text('status').notNull().default('pending'),
  timeoutMinutes: integer('timeout_minutes').notNull().default(0),
  startedAt: text('started_at').notNull().default(''),
  endedAt: text('ended_at').notNull().default(''),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})
