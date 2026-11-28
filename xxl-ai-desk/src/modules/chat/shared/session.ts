/*
 * 会话域数据契约：会话 DTO 与已持久化消息。
 *   - 会话运行时属性（状态 / 触发来源 / 人机模式 / Loop 模式 / 消息来源）
 *     由 Harness 统一拥有，这里 re-export 供渲染层与数据层使用。
 *
 * @author xuxueli 2026-11-29
 */

import type { ContextBreakdown, ReasoningLevel } from '@modules/common/shared/model'
import type { PermissionMode } from '@modules/common/shared/permission'
import type {
  MessageSource,
  SessionHumanMode,
  SessionLoopMode,
  SessionStatus,
  SessionTriggerType
} from '@modules/harness/shared'
import type { MessageStatus } from '@modules/harness/shared'

/* 权限模式等跨域契约由 common/shared 统一提供，这里保持本域原有出口 */
export { DEFAULT_PERMISSION_MODE, normalizePermissionMode } from '@modules/common/shared/permission'
export type { PermissionMode } from '@modules/common/shared/permission'

/* 会话运行时契约由 Harness 统一拥有 */
export {
  DEFAULT_SESSION_HUMAN_MODE,
  DEFAULT_SESSION_LOOP_MODE,
  SESSION_HUMAN_MODES,
  SESSION_LOOP_MODES,
  SESSION_STATUSES,
  SESSION_SUMMARY_MAX_CHARS,
  SESSION_TRIGGER_TYPES,
  normalizeSessionHumanMode,
  normalizeSessionLoopMode,
  normalizeSessionStatus,
  normalizeSessionTriggerType,
  resolveSessionHumanMode
} from '@modules/harness/shared'
export type {
  MessageSource,
  SessionHumanMode,
  SessionLoopMode,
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
  /* 权限模式（仅可查看 / 工作区内修改 / 完全权限） */
  permissionMode: PermissionMode
  /* 触发来源：手动 / 定时 / 续跑（仅备注） */
  triggerType: SessionTriggerType
  /* 定时任务触发时的来源任务 ID（0 表示非定时任务会话） */
  scheduleTaskId: number
  /* 人机模式（定时任务会话固定关闭） */
  humanMode: SessionHumanMode
  /* Loop 模式（普通 / Goal，Goal 预留） */
  loopMode: SessionLoopMode
  /* 会话状态（Loop 状态的唯一对外感知入口） */
  status: SessionStatus
  /* 最近一次模型响应的上下文分项估算（旧会话为 null） */
  contextBreakdown: ContextBreakdown | null
  /* 创建时间（ISO） */
  addTime: string
  /* 更新时间（ISO） */
  updateTime: string
}

/* 已持久化的消息记录 */
export interface StoredMessage {
  /* 主键 */
  id: number
  /* 所属会话主键 */
  sessionId: number
  /* 所属轮次：等于该轮真实用户提问消息 id */
  turnId: number
  /* 角色（user / assistant 等） */
  role: string
  /* 运行时注入来源；常规消息为 null */
  source: MessageSource | null
  /* 消息状态（非助手为空串） */
  status: MessageStatus | ''
  /* 文本内容（列表预览用） */
  content: string
  /* Agent 原始消息 JSON */
  data: string
  /* 创建时间（ISO） */
  addTime: string
}

/* 项目内按会话分组的增量消息（供 Agent 记忆生成） */
export interface ProjectMessageGroup {
  /* 会话 ID（记忆写入前校验来源会话是否仍存在） */
  sessionId: number
  /* 会话标题 */
  title: string
  /* 晚于游标的消息 */
  messages: StoredMessage[]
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
