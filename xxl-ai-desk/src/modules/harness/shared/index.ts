/*
 * Harness 跨进程公共契约出口。
 * @author xuxueli 2026-11-29
 */

export type {
  HarnessAgentSnapshot,
  HarnessDataSource,
  HarnessDeps,
  HarnessEventSink,
  HarnessProjectMessages,
  HarnessProjectSnapshot,
  HarnessProviderConfig,
  HarnessSessionSnapshot,
  HarnessSessionStore,
  HarnessSettings,
  HarnessStoredMessage,
  HarnessSummary,
  HarnessTurnMessage
} from './ports'
export type {
  ChatInteractionCancel,
  ChatInteractionPrompt,
  ChoiceInteractionRequest,
  InteractionOption,
  InteractionPermission,
  InteractionRequest,
  InteractionResult,
  PermissionInteractionRequest
} from './interaction'
export type { ChatEvent } from './event'
export type {
  MessageSource,
  SessionHumanMode,
  SessionLoopMode,
  SessionStatus,
  SessionTriggerType
} from './session'
export {
  DEFAULT_SESSION_HUMAN_MODE,
  DEFAULT_SESSION_LOOP_MODE,
  SESSION_HUMAN_MODES,
  SESSION_LOOP_MODES,
  SESSION_STATUSES,
  SESSION_SUMMARY_MAX_CHARS,
  SESSION_TRIGGER_TYPES,
  isRuntimeSource,
  normalizeSessionHumanMode,
  normalizeSessionLoopMode,
  normalizeSessionStatus,
  normalizeSessionTriggerType,
  resolveSessionHumanMode
} from './session'
export type {
  HarnessEventPayload,
  HostEvent,
  PathAction,
  MemoryGenerateInput,
  RunAgentInput,
  SessionSummaryGenerateInput,
  WorkerMessage,
  WorkerRequest
} from './protocol'
export { hasVisiblePart, messageStatusOf, normalizeMessageStatus } from './messageStatus'
export type { MessageStatus, MessageStatusSource } from './messageStatus'
