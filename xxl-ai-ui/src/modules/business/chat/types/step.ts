/**
 * 会话步骤模型（对齐 Desk Step）：步骤 = 一次模型请求 + 其触发的工具。
 * 事件解析统一构建 Step[]，聊天时间线再适配为 MessagePart[]。
 */

/** 工具来源：内置工具（含技能）/ MCP 工具 */
export type ToolSource = 'builtin' | 'mcp'

/** 步骤类型：思考 / 回答 / 提示 / 重试 / 错误 + 内置工具 + MCP */
export const STEP_KINDS = [
  'thinking',
  'answer',
  'notice',
  'retry',
  'error',
  'mcpTool',
  'skillLoad',
  'runCommand',
  'commandOutput',
  'killCommand',
  'fileRead',
  'fileWrite',
  'fileEdit',
  'fileList',
  'fileGlob',
  'fileSearch',
  'unknownTool'
] as const

export type StepKind = (typeof STEP_KINDS)[number]

/** 工具类步骤（排除思考/回答/提示/重试/错误） */
export type ToolStepKind = Exclude<StepKind, 'thinking' | 'answer' | 'notice' | 'retry' | 'error'>

/** 步骤状态 */
export type StepStatus = 'running' | 'success' | 'error' | 'aborted'

/** 步骤内事件 */
export interface StepItem {
  /** 唯一标识：stepId:seq */
  id: string
  /** 事件类型 */
  kind: StepKind
  /** 来源事件主键（渲染与落库事件 1:1 对齐） */
  eventId?: number
  /** 状态 */
  status: StepStatus
  /** 工具调用标识（运行时返回，开始/结束关联） */
  toolCallId?: string
  /** 工具注册名 */
  toolName?: string
  /** 工具展示名（MCP 为「服务名 · 工具标题」） */
  toolLabel?: string
  /** 工具来源 */
  source?: ToolSource
  /** 工具参数（原始 JSON 文本） */
  args?: string
  /** 文本或工具结果 */
  result?: string
  /** 结构化结果 */
  details?: string
  /** 开始 / 结束时间戳（毫秒） */
  startedAt: number
  endedAt?: number
  /** 耗时（毫秒） */
  durationMs?: number
}

/** 步骤 = 一次模型请求 + 其触发的工具执行 */
export interface Step {
  /** 唯一标识：turnId:stepNo */
  id: string
  /** 所属轮次（助手消息父消息 ID / 自身 ID） */
  turnId: number
  /** 轮次内序号（从 1 开始） */
  stepNo: number
  /** 状态 */
  status: StepStatus
  /** 开始 / 结束时间戳（毫秒） */
  startedAt: number
  endedAt?: number
  /** 步骤耗时（模型请求耗时） */
  durationMs?: number
  /** 步骤内事件（按发生顺序） */
  items: StepItem[]
}
