/*
 * MCP 工具装配：预算内等待连接就绪，未就绪则不阻塞首字，完成后追加到会话 Agent。
 *
 * @author xuxueli 2026-11-29
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import { createMcpTools } from './convert'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import type { AppLanguage } from '@modules/common/shared/i18n'

/* MCP 装配等待（毫秒）：连接已就绪（缓存命中）时几毫秒返回，本轮即有 MCP 工具 */
export const MCP_DISCOVERY_BUDGET = 2000

/* 装配入参 */
export interface McpAssemblyOptions {
  servers: McpRuntimeConfig[]
  resourcePermission: ResourcePermission
  language: AppLanguage
  runtimePath: string
  isAborted?: () => boolean
}

/* 装配结果：late 非空表示预算内未就绪，调用方应在其完成后追加 */
export interface McpAssembly {
  tools: AgentTool[]
  late: Promise<AgentTool[]> | null
}

/* 在预算内等待任务完成：超时返回 null，任务继续在后台执行 */
function withinBudget<T>(task: Promise<T>, budgetMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs)
  })
  return Promise.race([task, timeout]).finally(() => {
    if (timer) {
      clearTimeout(timer)
    }
  })
}

/* 装配 MCP 工具：预算内就绪直接返回，否则返回迟到 Promise */
export async function assembleMcpTools(options: McpAssemblyOptions): Promise<McpAssembly> {
  if (options.servers.length === 0) {
    return { tools: [], late: null }
  }
  const task = createMcpTools({
    servers: options.servers,
    resourcePermission: options.resourcePermission,
    language: options.language,
    runtimePath: options.runtimePath,
    isAborted: options.isAborted
  })
  const ready = await withinBudget(task, MCP_DISCOVERY_BUDGET)
  return ready === null ? { tools: [], late: task } : { tools: ready, late: null }
}
