/*
 * 对话域事件 / 交互契约出口：定义已由 Harness 统一拥有，这里 re-export。
 *
 * @author xuxueli 2026-11-29
 */

export type { ChatEvent } from '@modules/harness/shared'
export type {
  ChatInteractionCancel,
  ChatInteractionPrompt,
  ChoiceInteractionRequest,
  InteractionOption,
  InteractionPermission,
  InteractionRequest,
  InteractionResult,
  PermissionInteractionRequest
} from '@modules/harness/shared'
