/*
 * MCP 运行期能力：连通测试与工具列举统一走运行时进程，复用连接缓存。
 *
 * @author xuxueli 2026-11-29
 */

import type { McpRuntimeConfig, McpTestResult, McpToolMeta } from '@modules/plugin/mcp/shared'
import { t } from '@modules/common/main/i18n'
import {
  MCP_REQUEST_TIMEOUT,
  requestWorker
} from '../runtime/host'
import { harnessDeps } from '../wiring'

/* 连通测试（支持未保存草稿；配置由调用方解密后传入） */
export function testMcpByRuntime(
  server: McpRuntimeConfig,
  runtimePath: string
): Promise<McpTestResult> {
  return requestWorker<McpTestResult>(
    (requestId) => ({
      type: 'mcp-test',
      requestId,
      server,
      runtimePath,
      language: harnessDeps().data.getSettings().language
    }),
    MCP_REQUEST_TIMEOUT,
    t('runtime.error.mcpRequestTimeout')
  )
}

/* 列举已连接服务的工具（复用运行时连接缓存） */
export function listMcpToolsByRuntime(
  server: McpRuntimeConfig,
  runtimePath: string
): Promise<McpToolMeta[]> {
  return requestWorker<McpToolMeta[]>(
    (requestId) => ({
      type: 'mcp-tools',
      requestId,
      server,
      runtimePath,
      language: harnessDeps().data.getSettings().language
    }),
    MCP_REQUEST_TIMEOUT,
    t('runtime.error.mcpRequestTimeout')
  )
}
