/*
 * Harness Tool 组件（Worker 侧）公共出口：工具注册表、工具指南、运行时注入与工具契约。
 * @author xuxueli 2026-11-29
 */

export {
  buildToolGuide,
  createBuiltinToolEntries,
  setBrowserActionInvoker,
  setComputerActionInvoker,
  setRuntimePath
} from './registry'
export type { ToolContext, ToolEntry, ToolMeta } from './toolkit'
