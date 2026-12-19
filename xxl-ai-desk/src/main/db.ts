/*
 * 数据库组合根：聚合各领域模块的建表片段与种子，再交给公共运行时初始化。
 * @author xuxueli 2026-11-07
 */

import { initDatabase } from '@modules/common/main/db'
import type { DatabaseInitResult } from '@modules/common/main/db'
import { AGENT_DDL } from '@modules/plugin/agent/main/ddl'
import { APP_CENTER_DDL } from '@modules/appCenter/appCenter/main/ddl'
import { seedDefaultAgent } from '@modules/plugin/agent/main/seed'
import { CHAT_DDL } from '@modules/chat/main/ddl'
import { MCP_DDL } from '@modules/plugin/mcp/main/ddl'
import { seedMcpServers } from '@modules/plugin/mcp/main/seed'
import { PROJECT_DDL } from '@modules/plugin/project/main/ddl'
import { ensureDefaultProject } from '@modules/plugin/project/main/seed'
import { MEMORY_DDL } from '@modules/plugin/memory/main/ddl'
import { KNOWLEDGE_DDL } from '@modules/plugin/knowledge/main/ddl'
import { PROVIDER_DDL } from '@modules/settings/provider/main/ddl'
import { syncProvidersFromBackup } from '@modules/settings/provider/main'
import { SETTINGS_DDL } from '@modules/settings/settings/main/ddl'
import { SCHEDULE_DDL } from '@modules/schedule/main/ddl'
import { seedExampleScheduledTasks } from '@modules/schedule/main/seed'
import { SKILL_DDL } from '@modules/plugin/skill/main/ddl'
import { BOT_DDL } from '@modules/appCenter/apps/bot/main/ddl'

/* 各领域建表片段按依赖顺序拼接 */
const DDL = [PROVIDER_DDL, PROJECT_DDL, MEMORY_DDL, KNOWLEDGE_DDL, CHAT_DDL, SETTINGS_DDL, MCP_DDL, SKILL_DDL, AGENT_DDL, APP_CENTER_DDL, SCHEDULE_DDL, BOT_DDL].join('\n')

/* 初始化本地数据库（应用就绪后调用）：返回旧库备份重建结果 */
export function initDatabaseFromModules(): DatabaseInitResult {
  const result = initDatabase(DDL, [seedMcpServers, seedDefaultAgent, ensureDefaultProject, seedExampleScheduledTasks])
  /* 结构变化触发备份重建后，主动尝试从备份恢复供应商与模型，避免用户重新配置 */
  if (result.recovered) {
    syncProvidersFromBackup(result.backupFile)
  }
  return result
}
