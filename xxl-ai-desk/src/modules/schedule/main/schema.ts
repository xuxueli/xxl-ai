/*
 * 定时任务表结构与运行日志表结构。
 * @author xuxueli 2026-11-15
 */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type {
  ScheduleExpiredPolicy,
  ScheduleLogStatus,
  ScheduleLogTrigger,
  ScheduleSessionBlockPolicy,
  ScheduleSessionMode
} from '@modules/schedule/shared'

/* 定时任务：触发属性（trigger_*）+ 执行属性（handle_*） */
export const scheduledTaskTable = sqliteTable('desk_scheduled_task', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().default(''),
  handlePrompt: text('handle_prompt').notNull().default(''),
  handleProjectId: integer('handle_project_id').notNull().default(0),
  handleAgentId: integer('handle_agent_id').notNull().default(0),
  handleProviderId: integer('handle_provider_id').notNull().default(0),
  handleModelId: text('handle_model_id').notNull().default(''),
  handleReasoningLevel: text('handle_reasoning_level').notNull().default('default'),
  handleResourcePermission: text('handle_resource_permission').notNull().default('workspace-write'),
  triggerExpression: text('trigger_expression').notNull().default(''),
  handleSessionMode: text('handle_session_mode').$type<ScheduleSessionMode>().notNull().default('reuse'),
  handleSessionBlockPolicy: text('handle_session_block_policy')
    .$type<ScheduleSessionBlockPolicy>()
    .notNull()
    .default('skip'),
  triggerExpiredPolicy: text('trigger_expired_policy')
    .$type<ScheduleExpiredPolicy>()
    .notNull()
    .default('ignore'),
  handleTimeoutMinutes: integer('handle_timeout_minutes').notNull().default(0),
  triggerEnabled: integer('trigger_enabled').notNull().default(1),
  triggerLastAt: text('trigger_last_at').notNull().default(''),
  handleLastStatus: text('handle_last_status').notNull().default('idle'),
  handleLastError: text('handle_last_error').notNull().default(''),
  handleLastSessionId: integer('handle_last_session_id').notNull().default(0),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* 运行日志：每次触发一条，含被跳过的触发 */
export const scheduledLogTable = sqliteTable('desk_scheduled_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  taskId: integer('task_id').notNull().default(0),
  triggerType: text('trigger_type').$type<ScheduleLogTrigger>().notNull().default('schedule'),
  slotAt: text('slot_at').notNull().default(''),
  status: text('status').$type<ScheduleLogStatus>().notNull().default('running'),
  sessionId: integer('session_id').notNull().default(0),
  error: text('error').notNull().default(''),
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})
