/*
 * 会话域数据契约：会话 DTO 与已持久化消息。
 *   - 会话运行时属性（状态 / 触发来源 / 人机协同 / 运行模式 / 消息来源）
 *     由 Harness 统一拥有，这里 re-export 供渲染层与数据层使用。
 *
 * @author xuxueli 2026-11-29
 */

import type { ReasoningLevel } from '@modules/common/shared/model'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import type { SessionContext, SessionMetrics } from './metrics'
import type {
  MessageSource,
  SessionCollaborationMode,
  SessionRunMode,
  SessionStatus,
  SessionTriggerType
} from '@modules/harness/shared'
import type { MessageStatus } from '@modules/harness/shared'

/* 资源权限等跨域契约由 common/shared 统一提供，这里保持本域原有出口 */
export { DEFAULT_RESOURCE_PERMISSION, normalizeResourcePermission } from '@modules/common/shared/resourcePermission'
export type { ResourcePermission } from '@modules/common/shared/resourcePermission'

/* 会话运行时契约由 Harness 统一拥有 */
export {
  DEFAULT_SESSION_COLLABORATION_MODE,
  DEFAULT_SESSION_RUN_MODE,
  SESSION_COLLABORATION_MODES,
  SESSION_RUN_MODES,
  SESSION_STATUSES,
  SESSION_SUMMARY_MAX_CHARS,
  SESSION_TRIGGER_TYPES,
  normalizeSessionCollaborationMode,
  normalizeSessionRunMode,
  normalizeSessionStatus,
  normalizeSessionTriggerType,
  resolveSessionCollaborationMode
} from '@modules/harness/shared'
export type {
  MessageSource,
  SessionCollaborationMode,
  SessionRunMode,
  SessionStatus,
  SessionTriggerType
} from '@modules/harness/shared'

/* 会话（归属某项目，并绑定一个 Agent） */
export interface SessionDTO {
  /* 主键 */
  id: number
  /* 会话标题 */
  title: string
  /* 归属项目主键 */
  projectId: number
  /* 绑定的 Agent 主键（创建后不可修改） */
  agentId: number
  /* 绑定的供应商主键（0 表示未绑定，回退设置默认） */
  providerId: number
  /* 选用的模型 ID */
  modelId: string
  /* 推理等级：Default / Low / High / Max */
  reasoningLevel: ReasoningLevel
  /* 资源权限（仅可查看 / 工作区内修改 / 完全权限） */
  resourcePermission: ResourcePermission
  /* 触发来源：手动 / 定时 / 续跑（仅备注） */
  triggerType: SessionTriggerType
  /* 定时任务触发时的来源任务 ID（0 表示非定时任务会话） */
  scheduleTaskId: number
  /* 人机协同（定时任务会话固定自主决策） */
  collaborationMode: SessionCollaborationMode
  /* 运行模式（对话 / 目标，目标预留） */
  runMode: SessionRunMode
  /* 会话状态（Loop 状态的唯一对外感知入口） */
  status: SessionStatus
  /* 会话指标缓存 */
  metrics: SessionMetrics
  /* 最近一次上下文快照 */
  context: SessionContext
  /* 创建时间（ISO） */
  addTime: string
  /* 更新时间（ISO） */
  updateTime: string
}

/* 已持久化的消息记录：用户输入 / 助手最终输出 */
export interface StoredMessage {
  /* 主键 */
  id: number
  /* 所属会话主键 */
  sessionId: number
  /* 助手消息指向本轮用户消息；用户消息为 0 */
  parentMessageId: number
  /* 角色（user / assistant） */
  role: string
  /* 运行时注入来源；常规消息为 null */
  source: MessageSource | null
  /* 是否展示 */
  visible: boolean
  /* 消息状态（非助手为空串） */
  status: MessageStatus | 'running' | 'streaming' | ''
  /* 文本内容 */
  content: string
  /* 错误信息 */
  error: string
  /* 创建时间（ISO） */
  addTime: string
  /* 更新时间（ISO） */
  updateTime: string
}

/* 消息执行事件：模型请求 / 工具调用 / 通知 / 错误 */
export interface StoredMessageEvent {
  id: number
  sessionId: number
  messageId: number
  eventType: 'model' | 'tool' | 'notice' | 'error'
  status: 'running' | 'success' | 'error' | 'aborted' | 'skipped' | 'denied'
  stepNo: number
  llmData: string
  toolData: string
  tokenData: string
  content: string
  error: string
  durationMs: number
  startedAt: string
  endedAt: string
  addTime: string
  updateTime: string
}

/* 会话消息 + 事件：渲染层一次取回 */
export interface SessionConversation {
  messages: StoredMessage[]
  events: StoredMessageEvent[]
}

/* 会话消息分页查询：按消息分页，page 从 1 开始 */
export interface SessionMessagePageQuery {
  sessionId: number
  page: number
  pageSize: number
}

/* 会话消息分页结果：消息按时间倒序，事件随本页消息返回 */
export interface SessionMessagePage {
  messages: StoredMessage[]
  events: StoredMessageEvent[]
  /* 消息总数 */
  total: number
  /* 归一后的当前页 */
  page: number
  /* 归一后的每页条数 */
  pageSize: number
}

/* 运行时历史消息：由消息与事件重建 */
export interface HistoryMessage {
  id: number
  sessionId: number
  /* 所属持久化消息 ID：摘要游标使用 */
  messageId: number
  role: string
  source: MessageSource | null
  content: string
  data: string
  addTime: string
}

/* 项目内按会话分组的增量消息（供长期记忆生成） */
export interface ProjectMessageGroup {
  /* 会话 ID（记忆写入前校验来源会话是否仍存在） */
  sessionId: number
  /* 会话标题 */
  title: string
  /* 晚于游标的消息 */
  messages: HistoryMessage[]
}

/* 项目增量消息集合 */
export interface ProjectMessages {
  /* 按会话分组 */
  sessions: ProjectMessageGroup[]
  /* 总消息数 */
  total: number
  /* 本次读取到的最新消息时间（下次生成游标） */
  lastMessageTime: string
}
