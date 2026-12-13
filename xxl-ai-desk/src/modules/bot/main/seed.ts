/*
 * Bot 首次初始化：供应商与默认项目 / Agent 播种完成后，写入一份可直接使用的 Bot 配置。
 *   - 只在该表尚无数据时执行，不覆盖用户后续修改；
 *   - 默认模型优先 OpenCodeGo / deepseek-v4.1-flash，找不到时回退首个可用会话模型；
 *   - 默认项目绑定默认项目与内置 Agent，权限工作区可写。
 * @author xuxueli 2026-12-13
 */

import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { listAgents } from '@modules/plugin/agent/main'
import { listProjects } from '@modules/plugin/project/main'
import { defaultSessionTarget } from '@modules/settings/provider/main'
import { BOT_INSPECTION_DEFAULT_SECONDS, BOT_MEMORY_DEFAULT } from '../shared/contracts'
import { botTable } from './schema'

/* 首次写入 Bot 配置 */
export function ensureDefaultBot(): void {
  const db = getDb()
  const existing = db.select().from(botTable).all()
  if (existing.length > 0) {
    return
  }
  const target = defaultSessionTarget()
  const projects = listProjects()
  const agents = listAgents()
  const project = projects.find((item) => item.defaultWorkspace) ?? projects[0]
  const agent = agents.find((item) => item.builtin) ?? agents[0]
  const bindings =
    project && agent
      ? [
          {
            projectId: project.id,
            agentId: agent.id,
            providerId: 0,
            modelId: '',
            reasoningLevel: 'default' as const,
            resourcePermission: 'workspace-write' as const
          }
        ]
      : []
  const now = new Date().toISOString()
  db.insert(botTable)
    .values({
      id: 1,
      name: t('bot.defaultName'),
      instruction: t('bot.seed.instruction'),
      memory: '',
      memoryLastMessageId: 0,
      memoryConfigJson: JSON.stringify(BOT_MEMORY_DEFAULT),
      inspectionIntervalSeconds: BOT_INSPECTION_DEFAULT_SECONDS,
      providerId: target.providerId,
      modelId: target.modelId,
      reasoningLevel: 'default',
      projectBindingsJson: JSON.stringify(bindings),
      enabled: 1,
      addTime: now,
      updateTime: now
    })
    .run()
}
