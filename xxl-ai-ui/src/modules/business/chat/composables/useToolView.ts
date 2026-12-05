/**
 * 工具调用展示视图：统一委托步骤注册表，标题 / 图标 / 参数摘要只维护一份。
 */

import { resolveToolStepKind, stepDetail, stepIcon, stepTitle } from '../config/stepView'
import type { ToolCallState } from '../types'

/** 工具展示视图 */
export interface ToolView {
  /** 图标组件名（Element Plus 图标已全局注册） */
  icon: string
  /** 本地化动作标题 */
  title: string
  /** 关键参数摘要 */
  detail: string
}

/** 工具入参（模型生成的 JSON 对象） */
type ToolArgs = Record<string, unknown>

/** 解析工具入参 JSON（非 JSON 或空值返回空对象） */
function parseArgs(args: string | undefined): ToolArgs {
  if (!args) return {}
  try {
    const value = JSON.parse(args)
    return value && typeof value === 'object' ? (value as ToolArgs) : {}
  } catch {
    return {}
  }
}

/** 生成工具调用的展示视图 */
export function toolView(tool: ToolCallState): ToolView {
  const kind = resolveToolStepKind(tool.source, tool.name)
  const args = parseArgs(tool.args)
  return {
    icon: stepIcon(kind),
    title: stepTitle(kind),
    detail: stepDetail(kind, args, tool.label, tool.name)
  }
}

/** 工具参数 → 格式化的 JSON 文本（展开查看用） */
export function toolArgsText(args: string | undefined): string {
  if (!args) return ''
  try {
    return JSON.stringify(JSON.parse(args), null, 2)
  } catch {
    return args
  }
}
