/**
 * 工具调用展示视图：统一委托步骤注册表，标题 / 图标 / 参数摘要只维护一份。
 */

import { stepDetail, stepIcon, stepSeparator, stepTitle } from '../config/stepView'
import type { StepItem } from '../types'

/** 工具展示视图 */
export interface ToolView {
  /** 图标组件名（Element Plus 图标已全局注册） */
  icon: string
  /** 本地化动作标题 */
  title: string
  /** 标题与摘要之间的分隔符（知识库检索用「·」，与 MCP 展示一致） */
  separator: string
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
export function toolView(item: StepItem): ToolView {
  const args = parseArgs(item.args)
  return {
    icon: stepIcon(item.kind),
    title: stepTitle(item.kind),
    separator: stepSeparator(item.kind),
    detail: stepDetail(item.kind, args, item.toolLabel, item.toolName)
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
