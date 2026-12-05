/*
 * chat 模块跨进程公共契约出口。
 * @author xuxueli 2026-11-07
 */

export type { ChatApi, SessionApi } from './api'
export type { ChatEvent, ChatInteractionCancel, ChatInteractionPrompt, ChoiceInteractionRequest, InteractionOption, InteractionRequest, InteractionResult, PermissionInteractionRequest } from './contracts'
export { isRuntimeSource } from '@modules/harness/shared'
export type { MessageSource } from '@modules/harness/shared'
export { hasVisiblePart, messageStatusOf, normalizeMessageStatus } from '@modules/harness/shared'
export type { MessageStatus, MessageStatusSource } from '@modules/harness/shared'
export { CHAT_IPC, SESSION_IPC } from './ipc'
export {
  DEFAULT_RESOURCE_PERMISSION,
  DEFAULT_SESSION_COLLABORATION_MODE,
  DEFAULT_SESSION_RUN_MODE,
  SESSION_COLLABORATION_MODES,
  SESSION_RUN_MODES,
  SESSION_STATUSES,
  SESSION_SUMMARY_MAX_CHARS,
  SESSION_TRIGGER_TYPES,
  normalizeResourcePermission,
  normalizeSessionCollaborationMode,
  normalizeSessionRunMode,
  normalizeSessionStatus,
  normalizeSessionTriggerType,
  resolveSessionCollaborationMode
} from './session'
export type {
  ResourcePermission,
  ProjectMessageGroup,
  ProjectMessages,
  SessionDTO,
  SessionCollaborationMode,
  SessionRunMode,
  SessionStatus,
  SessionTriggerType,
  StoredMessage
} from './session'
