/*
 * MCP 域 IPC 注册：只负责配置读写，运行时按装配指纹在下一轮自动重建工具。
 * @author xuxueli 2026-11-07
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { t } from '@modules/common/main/i18n'
import { MCP_IPC } from '../shared/ipc'
import { deleteMcp, listMcps, saveMcp } from './service'
import { listMcpTools, testMcp } from './runtime'
import { discoverMcp, discoverMcpDetail, listMcpCategories } from './discover'
import { countAgentsByMcpId } from '@modules/plugin/agent/main'

export function registerMcpIpc(ipc: IpcContext): void {
  ipc.handle(MCP_IPC.list, () =>
    listMcps().map((mcp) => ({ ...mcp, agentCount: countAgentsByMcpId(mcp.id) }))
  )
  ipc.handle(MCP_IPC.save, (_event, dto) => saveMcp(dto))
  ipc.handle(MCP_IPC.remove, (_event, id: number) => {
    const agentCount = countAgentsByMcpId(id)
    if (agentCount > 0) {
      throw new Error(t('runtime.error.mcpInUse', [agentCount]))
    }
    deleteMcp(id)
  })
  ipc.handle(MCP_IPC.test, (_event, dto) => testMcp(dto))
  ipc.handle(MCP_IPC.tools, (_event, id: number) => listMcpTools(id))
  ipc.handle(MCP_IPC.discover, (_event, query) => discoverMcp(query))
  ipc.handle(MCP_IPC.categories, () => listMcpCategories())
  ipc.handle(MCP_IPC.detail, (_event, slug: string) => discoverMcpDetail(slug))
}
