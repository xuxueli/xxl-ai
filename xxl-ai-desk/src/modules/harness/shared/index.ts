/*
 * Harness 跨进程公共契约出口。
 * @author xuxueli 2026-11-29
 */

export type { ProviderModelConfig } from './provider'
export type {
  HarnessAgentSnapshot,
  HarnessDataSource,
  HarnessDeps,
  HarnessEventSink,
  HarnessProjectSnapshot,
  HarnessProviderConfig,
  HarnessSessionSnapshot,
  HarnessSessionStore,
  HarnessSettings,
  HarnessSummary,
  HarnessTurnMessage,
  HistoryMessage,
  ProjectMessageGroup,
  ProjectMessages,
  TurnToolEventInput
} from './ports'
export type {
  ApprovalInteractionRequest,
  ChatInteractionCancel,
  ChatInteractionPrompt,
  InteractionOption,
  InteractionPermission,
  InteractionRequest,
  InteractionResult,
  QuestionInteractionRequest
} from './interaction'
export type { ChatEvent } from './event'
export type {
  MessageSource,
  SessionCollaborationMode,
  SessionRunMode,
  SessionStatus,
  SessionTriggerType
} from './session'
export {
  DEFAULT_SESSION_COLLABORATION_MODE,
  DEFAULT_SESSION_RUN_MODE,
  SESSION_COLLABORATION_MODES,
  SESSION_RUN_MODES,
  SESSION_STATUSES,
  SESSION_SUMMARY_MAX_CHARS,
  SESSION_TRIGGER_TYPES,
  isRuntimeSource,
  normalizeSessionCollaborationMode,
  normalizeSessionRunMode,
  normalizeSessionStatus,
  normalizeSessionTriggerType,
  resolveSessionCollaborationMode
} from './session'
export type {
  HarnessEventPayload,
  HostEvent,
  PathAction,
  ToolSource,
  ModelRequestTrace,
  MemoryGenerateInput,
  RunAgentInput,
  SessionSummaryGenerateInput,
  WorkerMessage,
  WorkerRequest
} from './protocol'
export { hasVisiblePart, messageStatusOf, normalizeMessageStatus } from './messageStatus'
export type { MessageStatus, MessageStatusSource } from './messageStatus'
