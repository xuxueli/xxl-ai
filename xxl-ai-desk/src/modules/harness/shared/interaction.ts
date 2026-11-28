/*
 * Harness 人机交互契约：权限审批与方案选择的请求 / 结果 / 推送载荷。
 *
 * @author xuxueli 2026-11-29
 */

export interface InteractionOption {
  value: string
  label: string
  description?: string
}

export interface InteractionPermission {
  tool: string
  action: 'read' | 'write' | 'command'
  paths: string[]
  root: string
  command?: string
}

interface InteractionBase {
  title: string
  message?: string
}

export interface ChoiceInteractionRequest extends InteractionBase {
  kind: 'choice'
  options: InteractionOption[]
  multiple: boolean
  allowOther: boolean
  round?: number
  total?: number
}

export interface PermissionInteractionRequest extends InteractionBase {
  kind: 'permission'
  permission: InteractionPermission
}

export type InteractionRequest = ChoiceInteractionRequest | PermissionInteractionRequest

export type InteractionResult =
  | { status: 'submitted'; value: string | string[]; remember?: boolean }
  | { status: 'denied' }
  | { status: 'auto' }
  | { status: 'cancelled' }

export interface ChatInteractionPrompt {
  requestId: string
  sessionId: number
  request: InteractionRequest
}

export interface ChatInteractionCancel {
  requestId: string
}
