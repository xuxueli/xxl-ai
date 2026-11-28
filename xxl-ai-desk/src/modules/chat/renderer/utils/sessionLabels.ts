/*
 * 会话状态文案键：侧栏会话点与会话观测面板共用同一映射。
 * @author xuxueli 2026-11-29
 */

import type { SessionStatus } from '@modules/chat/shared'

/* 会话状态 → i18n key */
export const STATUS_LABEL_KEYS: Record<SessionStatus, string> = {
  idle: 'chat.status.idle',
  running: 'chat.status.running',
  'waiting-confirm': 'chat.status.waitingConfirm',
  completed: 'chat.status.completed',
  failed: 'chat.status.failed',
  aborted: 'chat.status.aborted'
}
