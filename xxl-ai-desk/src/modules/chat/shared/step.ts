/*
 * 全局步骤定义：会话轨迹与聊天共用的执行模型。
 *   - 只有两层：轮次（一次用户问答）→ 步骤（一次模型请求 + 工具执行）；
 *   - 思考 / 回答 / 工具 / 提示 / 重试 / 错误是步骤内事件；
 *   - 步骤不落库，由消息事件在渲染层统一构建。
 * @author xuxueli 2026-12-05
 */

import type { ToolSource } from '@modules/harness/shared'

/* 步骤内事件类型：全局唯一枚举，新增能力在此登记 */
export const STEP_KINDS = [
  'thinking',
  'answer',
  'notice',
  'retry',
  'error',
  'mcpTool',
  'ragSearch',
  'skillLoad',
  'runCommand',
  'fileRead',
  'fileGlob',
  'fileGrep',
  'fileWrite',
  'fileEdit',
  'browserOpen',
  'browserRead',
  'browserSnapshot',
  'browserMove',
  'browserDialog',
  'browserClick',
  'browserFill',
  'browserKeyboard',
  'browserDrag',
  'browserScroll',
  'browserUpload',
  'browserWait',
  'browserScreenshot',
  'browserInspect',
  'computerDisplays',
  'computerScreenshot',
  'computerCursor',
  'computerBatch',
  'computerClick',
  'computerMove',
  'computerKeyboard',
  'computerScroll',
  'computerDrag',
  'computerWait',
  'askUser',
  'unknownTool'
] as const

export type StepKind = (typeof STEP_KINDS)[number]

/* 步骤状态 */
export type StepStatus = 'running' | 'success' | 'error' | 'aborted' | 'skipped' | 'denied'

/* 模型请求技术信息：步骤的技术上下文 */
export interface StepTelemetry {
  providerId?: number
  modelId?: string
  httpStatus?: number
  request?: string
  response?: string
  contextWindow?: number
  contextBreakdown?: unknown
  tokens?: unknown
}

/* 步骤内事件：思考 / 回答 / 工具 / 提示 / 错误 */
export interface StepItem {
  /* 唯一标识：turnId:stepNo:seq */
  id: string
  /* 事件类型 */
  kind: StepKind
  /* 状态 */
  status: StepStatus
  /* 工具注册名 */
  toolName?: string
  /* 工具展示名（MCP 为「服务名 · 工具标题」） */
  toolLabel?: string
  /* 工具来源 */
  source?: ToolSource
  /* 工具参数 */
  args?: unknown
  /* 文本或工具结果 */
  result?: string
  /* 结构化结果 */
  details?: unknown
  /* 开始 / 结束时间戳（毫秒） */
  startedAt: number
  endedAt?: number
  /* 耗时（毫秒） */
  durationMs?: number
}

/* 步骤 = 一次模型请求 + 它触发的工具执行 */
export interface Step {
  /* 唯一标识：turnId:stepNo */
  id: string
  /* 所属轮次 */
  turnId: number
  /* 轮次内序号（从 1 开始） */
  stepNo: number
  /* 状态 */
  status: StepStatus
  /* 开始 / 结束时间戳（毫秒） */
  startedAt: number
  endedAt?: number
  /* 步骤耗时（模型请求耗时） */
  durationMs?: number
  /* 模型请求技术信息 */
  telemetry?: StepTelemetry
  /* 步骤内事件（按发生顺序） */
  items: StepItem[]
}

/* 内置工具名 → 步骤类型 */
const TOOL_KIND_BY_NAME: Record<string, StepKind> = {
  read: 'fileRead',
  glob: 'fileGlob',
  grep: 'fileGrep',
  write: 'fileWrite',
  edit: 'fileEdit',
  bash: 'runCommand',
  read_skill: 'skillLoad',
  ask_user: 'askUser'
}

/* 浏览器工具 action → 步骤类型：按动作还原聊天与观测中的展示标题 */
const BROWSER_KIND_BY_ACTION: Record<string, Record<string, StepKind>> = {
  browser_open: {
    goto: 'browserOpen',
    reload: 'browserOpen',
    back: 'browserOpen',
    forward: 'browserOpen',
    tab_list: 'browserOpen',
    tab_select: 'browserOpen',
    tab_close: 'browserOpen',
    wait: 'browserWait'
  },
  browser_read: {
    read: 'browserRead',
    snapshot: 'browserSnapshot',
    screenshot: 'browserScreenshot',
    inspect: 'browserInspect'
  },
  browser_operate: {
    click: 'browserClick',
    fill: 'browserFill',
    type: 'browserKeyboard',
    press: 'browserKeyboard',
    hover: 'browserMove',
    drag: 'browserDrag',
    scroll: 'browserScroll',
    upload: 'browserUpload',
    dialog: 'browserDialog'
  }
}

/* 桌面工具 action → 步骤类型：按动作区分展示标题 */
const COMPUTER_KIND_BY_ACTION: Record<string, Record<string, StepKind>> = {
  computer_read: {
    screenshot: 'computerScreenshot',
    displays: 'computerDisplays',
    cursor: 'computerCursor'
  },
  computer_operate: {
    move: 'computerMove',
    click: 'computerClick',
    drag: 'computerDrag',
    scroll: 'computerScroll',
    type: 'computerKeyboard',
    key: 'computerKeyboard',
    wait: 'computerWait'
  }
}

/* 读取工具参数里的 action（非法结构返回空串） */
function actionOf(args: unknown): string {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return ''
  }
  const action = (args as { action?: unknown }).action
  return typeof action === 'string' ? action : ''
}

/* 浏览器工具 → 步骤类型：缺省 action 时按工具默认动作兜底 */
function browserStepKind(toolName: string, action: string): StepKind | undefined {
  const table = BROWSER_KIND_BY_ACTION[toolName]
  if (!table) {
    return undefined
  }
  if (!action && toolName === 'browser_open') {
    return table.goto
  }
  return table[action]
}

/* 桌面工具 → 步骤类型：缺省 action 时 computer_read 默认截图，批量 steps 单独展示 */
function computerStepKind(
  toolName: string,
  action: string,
  args?: unknown
): StepKind | undefined {
  const table = COMPUTER_KIND_BY_ACTION[toolName]
  if (!table) {
    return undefined
  }
  if (
    toolName === 'computer_operate' &&
    args &&
    typeof args === 'object' &&
    Array.isArray((args as { steps?: unknown }).steps)
  ) {
    return 'computerBatch'
  }
  if (!action && toolName === 'computer_read') {
    return table.screenshot
  }
  return table[action]
}

/* 工具 → 步骤类型：唯一映射入口 */
export function resolveToolStepKind(
  source: ToolSource | undefined,
  toolName: string,
  args?: unknown
): StepKind {
  if (source === 'rag') {
    return 'ragSearch'
  }
  if (source === 'mcp' || toolName.startsWith('mcp_')) {
    return 'mcpTool'
  }
  const fixed = TOOL_KIND_BY_NAME[toolName]
  if (fixed) {
    return fixed
  }
  return (
    browserStepKind(toolName, actionOf(args)) ??
    computerStepKind(toolName, actionOf(args), args) ??
    'unknownTool'
  )
}
