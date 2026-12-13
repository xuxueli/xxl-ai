/*
 * Harness 会话运行时契约：会话状态、触发来源、人机协同、运行模式与消息来源。
 *   - 这些是 Loop 差异化行为的唯一属性来源；
 *   - Chat / Schedule 只消费，不重复定义。
 *
 * @author xuxueli 2026-11-29
 */

/* 会话摘要固定长度上限（字符） */
export const SESSION_SUMMARY_MAX_CHARS = 2000

/* 会话触发来源：用户手动对话 / 定时任务调度 / 中断续跑 */
export const SESSION_TRIGGER_TYPES = ['manual', 'schedule', 'resume', 'bot'] as const
export type SessionTriggerType = (typeof SESSION_TRIGGER_TYPES)[number]

export function normalizeSessionTriggerType(value: unknown): SessionTriggerType {
  return value === 'schedule' || value === 'resume' || value === 'bot' ? value : 'manual'
}

/* 人机协同：询问用户时交互请求推送渲染层；自主决策时由主进程无人值守结算 */
export const SESSION_COLLABORATION_MODES = ['ask-user', 'autonomous'] as const
export type SessionCollaborationMode = (typeof SESSION_COLLABORATION_MODES)[number]

export const DEFAULT_SESSION_COLLABORATION_MODE: SessionCollaborationMode = 'ask-user'

export function normalizeSessionCollaborationMode(value: unknown): SessionCollaborationMode {
  return value === 'autonomous' ? 'autonomous' : DEFAULT_SESSION_COLLABORATION_MODE
}

/* 运行模式：对话 / 目标（目标本期仅保留属性） */
export const SESSION_RUN_MODES = ['chat', 'goal'] as const
export type SessionRunMode = (typeof SESSION_RUN_MODES)[number]

export const DEFAULT_SESSION_RUN_MODE: SessionRunMode = 'chat'

export function normalizeSessionRunMode(value: unknown): SessionRunMode {
  return value === 'goal' ? 'goal' : DEFAULT_SESSION_RUN_MODE
}

/* 会话状态：Loop 状态的唯一对外感知入口 */
export const SESSION_STATUSES = [
  'idle',
  'running',
  'waiting-confirm',
  'completed',
  'failed',
  'aborted'
] as const
export type SessionStatus = (typeof SESSION_STATUSES)[number]

export function normalizeSessionStatus(value: unknown): SessionStatus {
  return SESSION_STATUSES.includes(value as SessionStatus) ? (value as SessionStatus) : 'idle'
}

/* 定时任务会话固定自主决策，其余来源使用会话自身属性 */
export function resolveSessionCollaborationMode(session: {
  triggerType: SessionTriggerType
  collaborationMode: SessionCollaborationMode
}): SessionCollaborationMode {
  return session.triggerType === 'schedule' || session.triggerType === 'bot'
    ? 'autonomous'
    : session.collaborationMode
}

/* 消息来源：仅运行时注入消息写入，常规消息保持为空 */
export type MessageSource = 'runtime:continue'

/* 是否运行时注入消息 */
export function isRuntimeSource(source: MessageSource | null): boolean {
  return source === 'runtime:continue'
}
