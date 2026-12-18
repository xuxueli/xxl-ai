/*
 * 工具调用展示：统一委托全局步骤注册表，聊天与会话观测共享同一套标题 / 图标 / 摘要。
 * @author xuxueli 2026-10-31
 */

import { resolveToolStepKind } from '@modules/chat/shared'
import { resolveToolLabel, stepDetail, stepIcon, stepTitle } from '@modules/chat/renderer/config/stepView'
import type { ToolCallState } from '@modules/chat/renderer/types'

/* 工具展示视图 */
export interface ToolView {
  /* 图标组件名（已全局注册） */
  icon: string
  /* 本地化动作标题 */
  title: string
  /* 关键参数摘要 */
  detail: string
}

/* 生成工具调用的展示视图 */
export function toolView(tool: ToolCallState): ToolView {
  const args = (tool.args ?? {}) as Record<string, unknown>
  const kind = resolveToolStepKind(tool.source, tool.name, tool.args)
  return {
    icon: stepIcon(kind),
    title: stepTitle(kind),
    detail: stepDetail(kind, args, resolveToolLabel(tool.toolLabel, tool.details))
  }
}

/* 工具参数 → 格式化的 JSON 文本（展开查看用） */
export function toolArgsText(args: unknown): string {
  if (args === undefined || args === null) {
    return ''
  }
  try {
    return JSON.stringify(args, null, 2)
  } catch {
    return String(args)
  }
}
