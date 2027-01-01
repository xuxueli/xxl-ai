/**
 * @fileoverview Session 类型定义
 * @description 会话、消息、事件与管理端列表类型，对应后端 Session / SessionMessage / SessionEvent
 * @author xuxueli 2026-11-22
 */

/** 会话状态：最近一轮的运行结果 */
export type SessionStatus = 'idle' | 'running' | 'completed' | 'failed' | 'aborted'

/** 消息状态：用户消息为 completed，助手消息从 running 收敛到终态 */
export type SessionMessageStatus =
  | 'completed'
  | 'running'
  | 'success'
  | 'error'
  | 'aborted'
  | 'truncated'

/** 事件类型：模型步骤 / 工具调用 / 运行提示 / 失败重试 / 错误（与后端 SessionEventTypeEnum 一致） */
export const SESSION_EVENT_TYPE = {
  MODEL: 'model',
  TOOL: 'tool',
  NOTICE: 'notice',
  RETRY: 'retry',
  ERROR: 'error'
} as const

export type SessionEventType = (typeof SESSION_EVENT_TYPE)[keyof typeof SESSION_EVENT_TYPE]

/** 事件状态 */
export type SessionEventStatus = 'running' | 'success' | 'error' | 'aborted'

/** 会话指标快照 */
export interface SessionMetrics {
  /** 用户轮次 */
  turns: number
  /** 真实模型响应步数 */
  steps: number
  /** 模型请求耗时合计（毫秒） */
  modelMs: number
  /** 工具执行耗时合计（毫秒） */
  toolMs: number
  /** 未缓存输入 token */
  inputTokens: number
  /** 缓存读取 token */
  cacheReadTokens: number
  /** 缓存写入 token */
  cacheWriteTokens: number
  /** 输出 token */
  outputTokens: number
  /** 累计 token */
  totalTokens: number
  /** 指标水位（最大事件 ID） */
  lastEventId: number
}

/** 会话上下文快照 */
export interface SessionContext {
  /** 最近一次模型响应的输入 token */
  used: number
  /** 上下文窗口；0 表示未知 */
  window: number
  /** 上下文分项估算 */
  breakdown?: {
    /** 系统提示词估算 token */
    systemTokens: number
    /** 工具定义估算 token */
    toolTokens: number
    /** 对话消息估算 token */
    messageTokens: number
  }
}

/** 会话（对应后端 Session 实体） */
export interface Session {
  /** 主键 */
  id: number
  /** Agent ID */
  agentId?: number
  /** 访客标识 */
  visitorId: string
  /** 会话标题 */
  title: string
  /** 会话状态 */
  status?: SessionStatus
  /** 触发来源：manual-普通会话、schedule-定时任务会话 */
  triggerType?: 'manual' | 'schedule'
  /** 指标快照（管理端） */
  metrics?: SessionMetrics
  /** 上下文快照（管理端） */
  context?: SessionContext
  /** 添加时间 */
  addTime?: string
  /** 更新时间 */
  updateTime?: string
  [key: string]: unknown
}

/** 会话事件（执行过程） */
export interface SessionEvent {
  /** 事件 ID */
  id: number
  /** 会话 ID */
  sessionId?: number
  /** 所属助手消息 ID */
  messageId: number
  /** 事件类型 */
  eventType: SessionEventType
  /** 事件状态 */
  status: SessionEventStatus
  /** 模型步骤号 */
  stepNo: number
  /** notice / retry 提示文本 */
  notice?: string
  /** error 错误文本 */
  error?: string
  /** 模型步骤数据（JSON） */
  llmData?: string
  /** 工具调用数据（JSON） */
  toolData?: string
  /** Token 数据（JSON） */
  tokenData?: string
  /** 耗时（毫秒） */
  durationMs?: number
  /** 事件开始时间 */
  startedAt?: string
  /** 事件结束时间 */
  endedAt?: string
  /** 添加时间 */
  addTime?: string
  /** 更新时间 */
  updateTime?: string
}

/** 会话附件（用户上传文件：名称 / 工作区相对路径 / 体积 / 分类） */
export interface SessionAttachment {
  /** 文件名（含扩展名） */
  name: string
  /** 工作区相对路径，如 tmp/报表.xlsx */
  path: string
  /** 字节数 */
  size: number
  /** 分类：image/text/markdown/pdf/word/excel/ppt/other */
  kind: string
}

/** 会话消息（只存用户输入与助手最终输出） */
export interface SessionMessage {
  /** 主键 */
  id?: number
  /** 会话 ID */
  sessionId?: number
  /** 助手消息指向本轮用户消息；用户消息为 0 */
  parentMessageId?: number
  /** 角色：user-用户、assistant-助手 */
  role: 'user' | 'assistant'
  /** 消息状态 */
  status?: SessionMessageStatus
  /** 用户输入 / 助手最终输出 */
  content: string
  /** 用户消息附件（助手消息为空） */
  attachments?: SessionAttachment[]
  /** 失败原因 */
  error?: string
  /** 轮次开始时间 */
  startedAt?: string
  /** 轮次结束时间 */
  endedAt?: string
  /** 添加时间 */
  addTime?: string
  /** 更新时间 */
  updateTime?: string
  [key: string]: unknown
}

/** 管理端会话列表项（含所属 Agent 名称） */
export interface SessionDTO {
  /** 主键 */
  id: number
  /** Agent ID */
  agentId?: number
  /** Agent 名称 */
  agentName?: string
  /** Agent 发布 UUID（工作区文件地址使用） */
  agentUuid?: string
  /** 访客标识 */
  visitorId: string
  /** 会话标题 */
  title: string
  /** 会话状态 */
  status?: SessionStatus
  /** 添加时间 */
  addTime?: string
  /** 更新时间 */
  updateTime?: string
  [key: string]: unknown
}

/** 管理端会话列表搜索栏参数（含分页） */
export interface SessionQuery {
  /** 当前页码 */
  pageNum: number
  /** 每页条数 */
  pageSize: number
  /** Agent 筛选，<=0 表示全部 */
  agentId?: number
  /** 会话标题，模糊匹配 */
  title?: string
  /** 访客标识，模糊匹配 */
  visitorId?: string
}

/** 会话消息分页查询参数（含分页） */
export interface SessionMessageQuery {
  /** 会话 ID */
  sessionId: number
  /** Agent ID（用于后端校验归属） */
  agentId?: number
  /** 当前页码 */
  pageNum: number
  /** 每页条数 */
  pageSize: number
}
