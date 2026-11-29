/*
 * Agent 内置种子：首次初始化写入 3 个预设 Agent（默认 Agent 不允许删除）。
 *   - 通用助手（默认）/ 编程助手 / 陪伴交流；
 *   - MCP / SKILL 默认不选择；
 *   - 内置工具使用预设组合，未指定时回落到默认组合：文件 / 终端 / 浏览器 / 人机交互开启，通用关闭。
 * @author xuxueli 2026-11-07
 */

import type Database from 'better-sqlite3'
import { translate } from '@modules/common/shared/i18n'
import { AGENT_AVATAR_PRESETS } from '@modules/plugin/agent/shared/agentPresets'
import { DEFAULT_AGENT_TOOLS } from '@modules/plugin/agent/shared'

/* 内置 Agent 初始化标记：写入成功后不再重置，避免用户删除后被重新写回 */
const AGENT_SEED_KEY = 'seed.agent'

/* 初始化的预设 Agent（第一个为默认内置 Agent） */
const SEED_PRESET_IDS = ['assistant', 'coder', 'companion'] as const

/* 预设 Agent 工具默认值同步标记：仅执行一次，避免覆盖用户后续自定义 */
const AGENT_PRESET_TOOLS_SEED_KEY = 'seed.agent.preset-tools'

/* 读取设置表中的原始值（不依赖 settings 领域实现） */
function readSetting(db: Database.Database, key: string): string {
  const row = db.prepare('SELECT value FROM desk_setting WHERE key = ?').get(key) as
    | { value: string }
    | undefined
  return row?.value ?? ''
}

/* 预设 Agent 工具默认值同步：仅调整仍处于旧默认组合的预设 Agent */
function syncPresetAgentTools(db: Database.Database): void {
  const synced = db.prepare('SELECT 1 FROM desk_setting WHERE key = ?').get(AGENT_PRESET_TOOLS_SEED_KEY)
  if (synced) {
    return
  }
  const placeholders = SEED_PRESET_IDS.map(() => '?').join(', ')
  db.prepare(
    `UPDATE desk_agent
       SET tool_interaction = 1
     WHERE avatar IN (${placeholders})
       AND tool_fs = 1
       AND tool_shell = 1
       AND tool_browser = 1
       AND tool_general = 0
       AND tool_interaction = 0`
  ).run(...SEED_PRESET_IDS)
  db.prepare('INSERT OR REPLACE INTO desk_setting (key, value) VALUES (?, ?)').run(
    AGENT_PRESET_TOOLS_SEED_KEY,
    new Date().toISOString()
  )
}

export function seedDefaultAgent(db: Database.Database): void {
  syncPresetAgentTools(db)
  const seeded = db.prepare('SELECT 1 FROM desk_setting WHERE key = ?').get(AGENT_SEED_KEY)
  if (seeded) {
    return
  }
  const language = readSetting(db, 'language') === 'en' ? 'en' : 'zh'
  const now = new Date().toISOString()
  const skillIds = '[]'
  const mcpIds = '[]'

  const insert = db.prepare(`
    INSERT OR IGNORE INTO desk_agent
      (name, description, avatar, system_prompt, skill_ids, mcp_ids,
       tool_fs, tool_shell, tool_browser, tool_general, tool_interaction,
       builtin, add_time, update_time)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const markSeeded = db.prepare('INSERT OR REPLACE INTO desk_setting (key, value) VALUES (?, ?)')

  db.transaction(() => {
    for (let index = 0; index < SEED_PRESET_IDS.length; index += 1) {
      const preset = AGENT_AVATAR_PRESETS.find((item) => item.id === SEED_PRESET_IDS[index])
      if (!preset?.preset) {
        continue
      }
      const builtin = index === 0 ? 1 : 0
      const name = translate(language, preset.labelKey)
      const description = translate(language, preset.preset.descriptionKey)
      const systemPrompt = preset.preset.promptKey
        ? translate(language, preset.preset.promptKey)
        : ''
      const tools = preset.preset.tools ?? DEFAULT_AGENT_TOOLS
      const toolValues = [
        tools.fs ? 1 : 0,
        tools.shell ? 1 : 0,
        tools.browser ? 1 : 0,
        tools.general ? 1 : 0,
        tools.interaction ? 1 : 0
      ]
      insert.run(
        name,
        description,
        preset.id,
        systemPrompt,
        skillIds,
        mcpIds,
        ...toolValues,
        builtin,
        now,
        now
      )
    }
    markSeeded.run(AGENT_SEED_KEY, now)
  })()
}
