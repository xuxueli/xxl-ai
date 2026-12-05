/*
 * 内置工具装配：按资源权限与工具开关生成工具集与工具指南。
 *   - 具体工具实现仍在各能力域 worker；
 *   - Harness 只负责装配与提示，不复制工具策略。
 *
 * @author xuxueli 2026-11-29
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import {
  buildToolGuide,
  createBuiltinToolEntries,
  type ToolContext,
  type ToolEntry
} from './registry'

/* 装配结果：entries 供工具指南使用，tools 交给 Pi Agent */
export interface BuiltinTools {
  entries: ToolEntry[]
  tools: AgentTool[]
  guide: string
}

/* 装配内置工具：开关关闭的域不创建，资源权限在注册表内统一过滤 */
export async function assembleBuiltinTools(context: ToolContext): Promise<BuiltinTools> {
  const entries = await createBuiltinToolEntries(context)
  return {
    entries,
    tools: entries.map((entry) => entry.tool),
    guide: buildToolGuide(entries, context.language)
  }
}
