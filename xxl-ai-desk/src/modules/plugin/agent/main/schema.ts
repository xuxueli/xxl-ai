/*
 * Agent 表结构：Agent 配置（图标标识 / 指令 / 技能 / MCP / 内置工具）。
 * @author xuxueli 2026-11-07
 */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { DEFAULT_AGENT_TOOLS_JSON } from '../shared'

/* Agent 配置 */
export const agentTable = sqliteTable('desk_agent', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().default(''),
  description: text('description').notNull().default(''),
  avatar: text('avatar').notNull().default('assistant'), /* 预设标识 id */
  systemPrompt: text('system_prompt').notNull().default(''), /* 系统指令（≤2000 字） */
  skillIds: text('skill_ids').notNull().default('[]'), /* 选用的技能 id（JSON 数组） */
  mcpIds: text('mcp_ids').notNull().default('[]'), /* 选用的 MCP id（JSON 数组） */
  kbIds: text('kb_ids').notNull().default('[]'), /* 关联的知识库 id（JSON 数组） */
  tools: text('tools').notNull().default(DEFAULT_AGENT_TOOLS_JSON), /* 内置工具分类开关（JSON 数组） */
  builtin: integer('builtin').notNull().default(0), /* 1=默认内置 Agent（禁止删除） */
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})
