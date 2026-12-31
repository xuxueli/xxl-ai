/*
 * 文件与终端类内置工具入口：按读 / 写 / 终端职责聚合，保持注册表只依赖单一工厂。
 *   - 读取类见 fsRead.ts，搜索类见 fsSearch.ts，写入类见 fsWrite.ts，终端见 shell.ts；
 *   - 共用统一沙箱闸门与元信息规范。
 *
 * @author xuxueli 2026-10-31
 */

import type { ToolContext, ToolEntry } from './toolkit'
import { createFsReadTools } from './fsRead'
import { createFsSearchTools } from './fsSearch'
import { createFsWriteTools } from './fsWrite'
import { createShellTools } from './shell'

/* 构建文件与终端类工具（读取 + 写入 + 终端，顺序即装配顺序） */
export async function createFileTerminalTools(context: ToolContext): Promise<ToolEntry[]> {
  const readTools = await createFsReadTools(context)
  const searchTools = await createFsSearchTools(context)
  const writeTools = await createFsWriteTools(context)
  const shellTools = await createShellTools(context)
  return [...readTools, ...searchTools, ...writeTools, ...shellTools]
}
