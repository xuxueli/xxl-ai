/**
 * 对话模块 类型定义（公开对话页）
 * 会话/消息数据模型见 session 模块类型；此处补充执行过程（思考/工具/正文）渲染类型。
 */

/** Agent 基础信息（公开，免登录对话页展示） */
export interface AgentChatInfo {
  id: number
  name: string
  intro?: string
  status: number
  publishStatus: number
  [key: string]: unknown
}

/** 工具调用状态（入参/结果均为展示文本，已按后端上限截断） */
export interface ToolCallState {
  /** 调用标识（开始/结束事件关联） */
  id: string
  /** 工具名称（MCP 工具为「服务名__工具名」） */
  name: string
  /** 工具展示名（MCP 为「服务名 · 工具名」，可空） */
  label?: string
  /** 调用状态：执行中 / 成功 / 失败 */
  status: 'running' | 'done' | 'error'
  /** 调用入参（模型给出的 JSON 文本） */
  args?: string
  /** 工具返回文本 */
  result?: string
  /** 结构化详情（结果为 JSON 对象/数组时保留） */
  details?: string
  /** 工具执行耗时（毫秒） */
  durationMs?: number
}

/** 助手消息的有序片段：思考 / 工具 / 正文，按模型实际发生顺序记录 */
export type MessagePart =
  | { type: 'thinking'; text: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; tool: ToolCallState }

/** 工具调用 SSE 事件负载（后端 tool 事件） */
export interface ToolCallPayload {
  id: string
  name: string
  status: ToolCallState['status']
  label?: string
  args?: string
  result?: string
  details?: string
  durationMs?: number
}

/** 本轮 Token 用量（input/output 为 prompt/completion，兼容 Desk 字段命名） */
export interface UsageLike {
  input?: number
  output?: number
  totalTokens?: number
  cacheRead?: number
  cacheWrite?: number
}

/** 对话消息（渲染用）：在会话消息基础上补充执行过程与轮次时间 */
export interface ChatMessage {
  /** 主键 */
  id?: number
  /** 对话 ID */
  sessionId?: number
  /** 角色：user-用户、assistant-助手 */
  role: string
  /** 思考过程（推理模型，纯文本汇总） */
  reasoning?: string
  /** 消息内容 */
  content: string
  /** 执行过程片段（助手消息；用户消息为空） */
  parts: MessagePart[]
  /** 本轮 Token 用量（助手消息，可空） */
  usage?: UsageLike
  /** 本轮模型响应次数（助手消息） */
  steps?: number
  /** 状态：0-生成中、1-完成、2-失败、3-中断、4-截断 */
  status?: number
  /** 添加时间 */
  addTime?: string
  /** 更新时间（成功后作为轮次结束时间） */
  updateTime?: string
  /** 是否仍在生成中 */
  pending?: boolean
  /** 本轮流式失败（历史失败态由 status 判断） */
  error?: boolean
  /** 本轮开始时间戳（毫秒） */
  startedAt?: number
  /** 本轮结束时间戳（毫秒） */
  endedAt?: number
}
