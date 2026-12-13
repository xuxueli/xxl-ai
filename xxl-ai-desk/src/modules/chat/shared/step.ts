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
  'fileWrite',
  'fileEdit',
  'fileDelete',
  'fileMove',
  'fileList',
  'fileGlob',
  'fileSearch',
  'browserOpen',
  'browserRead',
  'browserSnapshot',
  'browserMove',
  'browserClick',
  'browserFill',
  'browserType',
  'browserPress',
  'browserScroll',
  'browserWait',
  'browserScreenshot',
  'browserInspect',
  'browserTabs',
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
  read_file: 'fileRead',
  write_file: 'fileWrite',
  edit_file: 'fileEdit',
  delete_file: 'fileDelete',
  move_file: 'fileMove',
  list_directory: 'fileList',
  glob_files: 'fileGlob',
  search_files: 'fileSearch',
  run_command: 'runCommand',
  read_skill: 'skillLoad',
  open_browser: 'browserOpen',
  read_browser: 'browserRead',
  snapshot_browser: 'browserSnapshot',
  move_browser: 'browserMove',
  click_browser: 'browserClick',
  fill_browser: 'browserFill',
  type_browser: 'browserType',
  press_browser: 'browserPress',
  scroll_browser: 'browserScroll',
  wait_browser: 'browserWait',
  screenshot_browser: 'browserScreenshot',
  inspect_browser: 'browserInspect',
  browser_tabs: 'browserTabs',
  ask_user: 'askUser'
}

/* 工具 → 步骤类型：唯一映射入口 */
export function resolveToolStepKind(source: ToolSource | undefined, toolName: string): StepKind {
  if (source === 'rag') {
    return 'ragSearch'
  }
  if (source === 'mcp' || toolName.startsWith('mcp_')) {
    return 'mcpTool'
  }
  return TOOL_KIND_BY_NAME[toolName] ?? 'unknownTool'
}
