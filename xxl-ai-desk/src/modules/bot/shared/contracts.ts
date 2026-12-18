/*
 * Bot 域跨进程契约：定义、项目绑定、消息、任务计划与进度、记忆阈值。
 * @author xuxueli 2026-12-13
 */

import type { ReasoningLevel } from '@modules/common/shared/model'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'

/* 指令 / 记忆长度上限（字符） */
export const BOT_INSTRUCTION_MAX_CHARS = 8000
export const BOT_MEMORY_MAX_CHARS = 8000

/* 记忆压缩默认阈值 */
export const BOT_MEMORY_DEFAULT = {
  minIntervalMinutes: 5,
  messageThreshold: 20
} as const

/* 记忆阈值范围 */
export const BOT_MEMORY_INTERVAL_MIN = 1
export const BOT_MEMORY_INTERVAL_MAX = 1440
export const BOT_MEMORY_THRESHOLD_MIN = 1
export const BOT_MEMORY_THRESHOLD_MAX = 200

/* 任务巡检默认间隔（秒）与范围 */
export const BOT_INSPECTION_DEFAULT_SECONDS = 10
export const BOT_INSPECTION_MIN_SECONDS = 5
export const BOT_INSPECTION_MAX_SECONDS = 600

/* 按会话 ID 查看正文：单次读取上限（字符）与连续查看轮数上限 */
export const BOT_SESSION_READ_MAX_CHARS = 12_000
export const BOT_SESSION_READ_MAX_ROUNDS = 3

/* 任务驱动与死循环防护 */
export const BOT_INSPECTION_GUARD = 10_000
export const BOT_MAX_STEP_ATTEMPTS = 3
export const BOT_MAX_PROGRESS_FAILURES = 20
export const BOT_MAX_REPLANS = 20
export const BOT_MAX_STEPS = 20
export const BOT_MAX_CONCURRENT_TASKS = 2

/* 对话历史窗口（条） */
export const BOT_HISTORY_LIMIT = 40

/* 记忆 JSON 配置 */
export interface BotMemoryConfig {
  /* 距上次记忆的最短间隔（分钟） */
  minIntervalMinutes: number
  /* 新消息阈值（条） */
  messageThreshold: number
}

/* 项目执行绑定 */
export interface BotProjectBinding {
  projectId: number
  agentId: number
  /* 0=用 Bot 默认 */
  providerId: number
  /* 空=用 Bot 默认 */
  modelId: string
  reasoningLevel: ReasoningLevel
  resourcePermission: ResourcePermission
}

/* Bot 定义 */
export interface BotDTO {
  id: number
  name: string
  instruction: string
  memory: string
  memoryLastMessageId: number
  memoryConfig: BotMemoryConfig
  inspectionIntervalSeconds: number
  providerId: number
  modelId: string
  reasoningLevel: ReasoningLevel
  projectBindings: BotProjectBinding[]
  enabled: boolean
  addTime: string
  updateTime: string
}

/* 保存 Bot 定义入参 */
export interface BotSaveInput {
  name?: string
  instruction?: string
  memory?: string
  memoryConfig?: Partial<BotMemoryConfig>
  inspectionIntervalSeconds?: number
  providerId?: number
  modelId?: string
  reasoningLevel?: ReasoningLevel
  projectBindings?: BotProjectBinding[]
  enabled?: boolean
}

/* 巡检运行状态：上次 / 下次巡检时间，空串表示未执行 / 未安排 */
export interface BotInspectionStatusDTO {
  lastRunAt: string
  nextRunAt: string
}

/* 对话角色 / 状态 */
export type BotMessageRole = 'user' | 'bot' | 'notice'
export type BotMessageStatus = 'running' | 'success' | 'error' | 'aborted'

/*
 * Bot 操作事件枚举：记录消息对应的关键操作。
 *   - chat.reply / task.create 属于对话消息；
 *   - 其余为任务同步事件，由固定卡片呈现，event_value 为定位与判断所需的关键信息。
 */
export const BOT_EVENT = {
  chatReply: 'chat.reply',
  taskCreate: 'task.create',
  taskDispatch: 'task.dispatch',
  taskRetry: 'task.retry',
  taskProgress: 'task.progress',
  taskReplan: 'task.replan',
  taskComplete: 'task.complete',
  taskFail: 'task.fail',
  taskTimeout: 'task.timeout',
  taskCancel: 'task.cancel',
  taskSummary: 'task.summary',
  sessionCreate: 'session.create',
  sessionSend: 'session.send'
} as const

export type BotEventType = (typeof BOT_EVENT)[keyof typeof BOT_EVENT]

/* 操作事件：每条消息记录一个关键操作 */
export interface BotEvent {
  seq: number
  eventType: BotEventType
  /* 操作关键信息：JSON 字符串，渲染层按 taskId 等字段定位任务与步骤 */
  eventValue: string
  at: string
}

/* 解析事件关键信息：畸形数据回退为空对象 */
export function parseBotEventValue(event: BotEvent): Record<string, unknown> {
  try {
    const value = JSON.parse(event.eventValue) as unknown
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/* 单条消息保留的操作事件上限 */
export const BOT_MESSAGE_EVENT_MAX = 50

/* 解析操作事件 JSON：历史数据、脏数据统一回退为空数组 */
export function parseBotEvents(raw: string): BotEvent[] {
  if (!raw) {
    return []
  }
  try {
    const value = JSON.parse(raw) as BotEvent[]
    if (!Array.isArray(value)) {
      return []
    }
    const types = new Set<string>(Object.values(BOT_EVENT))
    return value
      .filter(
        (item) =>
          item &&
          types.has(item.eventType) &&
          typeof item.eventValue === 'string' &&
          item.eventValue !== ''
      )
      .slice(-BOT_MESSAGE_EVENT_MAX)
  } catch {
    return []
  }
}

/* Bot 消息 */
export interface BotMessageDTO {
  id: number
  role: BotMessageRole
  status: BotMessageStatus
  content: string
  error: string
  events: BotEvent[]
  addTime: string
  updateTime: string
}

/* 任务状态：待执行 / 执行中 / 失败 / 完成 / 取消 */
export type BotTaskStatus = 'pending' | 'running' | 'failed' | 'completed' | 'cancelled'

/* 步骤状态 */
export type BotTaskStepStatus = 'pending' | 'running' | 'success' | 'failed'

/* 规划步骤：每步绑定一个项目 */
export interface BotTaskPlanStep {
  no: number
  projectId: number
  title: string
  goal: string
  acceptance: string
}

/* 步骤进度：每步只维护一个会话 */
export interface BotTaskStepProgress {
  no: number
  status: BotTaskStepStatus
  progress: string
  attempts: number
  sessionId: number
}

/* 任务 DTO：派生字段仅用于展示 */
export interface BotTaskDTO {
  id: number
  title: string
  goal: string
  acceptance: string
  plan: BotTaskPlanStep[]
  /* 步骤进度：与计划同序的数组 */
  progress: BotTaskStepProgress[]
  /* 连续处理失败次数 */
  progressFailCount: number
  /* 连续重规划次数 */
  replanCount: number
  status: BotTaskStatus
  currentStepNo: number
  progressPercent: number
  progressSummary: string
  sessionIds: number[]
  projectIds: number[]
  timeoutMinutes: number
  startedAt: string
  endedAt: string
  addTime: string
  updateTime: string
}

/* 任务命令：仅由 Bot 对话触发 */
export type BotTaskCommand = 'cancel' | 'retry'

/* 新建项目会话结果：仅暴露会话主键，会话数据由 chat 域读取 */
export interface BotSessionCreateResult {
  sessionId: number
}

/* Bot 变化事件 */
export type BotChangedEvent =
  | { type: 'message'; message: BotMessageDTO }
  | { type: 'message-delta'; id: number; text: string }
  | { type: 'task'; taskId: number }
  | { type: 'definition' }

/* 契约是否包含某个项目绑定 */
export function bindingOf(
  bot: BotDTO,
  projectId: number
): BotProjectBinding | null {
  return bot.projectBindings.find((item) => item.projectId === projectId) ?? null
}
