/*
 * 会话、消息与执行事件表结构。
 *   - 会话保存属性、摘要与指标/上下文快照；
 *   - 消息只保存用户输入与助手最终输出；
 *   - 事件保存模型请求、工具调用、提示与错误。
 * @author xuxueli 2026-12-05
 */

import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'
import type { MessageSource } from '@modules/chat/shared'

/* 会话表：绑定项目 / Agent / 供应商 / 模型，并保存指标与上下文快照 */
export const sessionTable = sqliteTable('desk_session', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull().default(''),
  projectId: integer('project_id').notNull().default(0),
  agentId: integer('agent_id').notNull().default(0),
  providerId: integer('provider_id').notNull().default(0),
  modelId: text('model_id').notNull().default(''),
  reasoningLevel: text('reasoning_level').notNull().default('default'),
  resourcePermission: text('resource_permission').notNull().default('workspace-write'),
  triggerType: text('trigger_type').notNull().default('manual'),
  scheduleTaskId: integer('schedule_task_id').notNull().default(0),
  collaborationMode: text('collaboration_mode').notNull().default('ask-user'),
  runMode: text('run_mode').notNull().default('chat'),
  status: text('status').notNull().default('idle'),
  summary: text('summary').notNull().default(''),
  summaryLastMessageId: integer('summary_last_message_id').notNull().default(0),
  summaryUpdateTime: text('summary_update_time').notNull().default(''),
  metricsJson: text('metrics_json').notNull().default('{}'), /* 指标快照 JSON */
  contextJson: text('context_json').notNull().default('{}'), /* 上下文快照 JSON */
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* 消息表：用户输入与助手最终输出；parentMessageId 指向本轮用户消息 */
export const messageTable = sqliteTable('desk_message', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionId: integer('session_id').notNull(),
  parentMessageId: integer('parent_message_id').notNull().default(0),
  role: text('role').notNull().default(''),
  source: text('source').$type<MessageSource>(),
  visible: integer('visible').notNull().default(1),
  status: text('status').notNull().default(''),
  content: text('content').notNull().default(''),
  attachmentsJson: text('attachments_json').notNull().default('[]'),
  error: text('error').notNull().default(''),
  startedAt: text('started_at').notNull().default(''),
  endedAt: text('ended_at').notNull().default(''),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* 执行事件表：只归属于某条助手消息 */
export const messageEventTable = sqliteTable('desk_message_event', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionId: integer('session_id').notNull(),
  messageId: integer('message_id').notNull(),
  eventType: text('event_type').notNull(),
  status: text('status').notNull().default('running'),
  stepNo: integer('step_no').notNull().default(0),
  llmData: text('llm_data').notNull().default('{}'),
  toolData: text('tool_data').notNull().default('{}'),
  tokenData: text('token_data').notNull().default('{}'),
  content: text('content').notNull().default(''),
  error: text('error').notNull().default(''),
  durationMs: integer('duration_ms').notNull().default(0),
  startedAt: text('started_at').notNull().default(''),
  endedAt: text('ended_at').notNull().default(''),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})
