/*
 * Harness 会话运行时契约：会话状态、触发来源、人机模式、Loop 模式与消息来源。
 *   - 这些是 Loop 差异化行为的唯一属性来源；
 *   - Chat / Schedule 只消费，不重复定义。
 *
 * @author xuxueli 2026-11-29
 */

/* 会话摘要固定长度上限（字符） */
export const SESSION_SUMMARY_MAX_CHARS = 2000

/* 会话触发来源：用户手动对话 / 定时任务调度 / 中断续跑 */
export const SESSION_TRIGGER_TYPES = ['manual', 'schedule', 'resume'] as const
export type SessionTriggerType = (typeof SESSION_TRIGGER_TYPES)[number]

export function normalizeSessionTriggerType(value: unknown): SessionTriggerType {
  return value === 'schedule' || value === 'resume' ? value : 'manual'
}

/* 人机模式：开启时交互请求推送渲染层；关闭时由主进程无人值守结算 */
export const SESSION_HUMAN_MODES = ['on', 'off'] as const
export type SessionHumanMode = (typeof SESSION_HUMAN_MODES)[number]

export const DEFAULT_SESSION_HUMAN_MODE: SessionHumanMode = 'on'

export function normalizeSessionHumanMode(value: unknown): SessionHumanMode {
  return value === 'off' ? 'off' : DEFAULT_SESSION_HUMAN_MODE
}

/* Loop 模式：普通 / Goal（Goal 本期仅保留属性） */
export const SESSION_LOOP_MODES = ['normal', 'goal'] as const
export type SessionLoopMode = (typeof SESSION_LOOP_MODES)[number]

export const DEFAULT_SESSION_LOOP_MODE: SessionLoopMode = 'normal'

export function normalizeSessionLoopMode(value: unknown): SessionLoopMode {
  return value === 'goal' ? 'goal' : DEFAULT_SESSION_LOOP_MODE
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

/* 定时任务会话固定关闭人机模式，其余来源使用会话自身属性 */
export function resolveSessionHumanMode(session: {
  triggerType: SessionTriggerType
  humanMode: SessionHumanMode
}): SessionHumanMode {
  return session.triggerType === 'schedule' ? 'off' : session.humanMode
}

/* 消息来源：仅运行时注入消息写入，常规消息保持为空 */
export type MessageSource = 'runtime:continue'

/* 是否运行时注入消息 */
export function isRuntimeSource(source: MessageSource | null): boolean {
  return source !== null
}
