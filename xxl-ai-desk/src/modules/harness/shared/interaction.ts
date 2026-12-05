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
  | { status: 'answered'; value: string | string[] } /* 用户作答（question） */
  | { status: 'allowed'; remember?: boolean } /* 用户批准（approval） */
  | { status: 'declined' } /* 用户拒绝 / 取消作答 */
  | { status: 'autonomous' } /* 自主决策，交回模型 */
  | { status: 'cancelled' } /* 中止、会话删除、运行时退出 */

export interface ChatInteractionPrompt {
  requestId: string
  sessionId: number
  request: InteractionRequest
}

export interface ChatInteractionCancel {
  requestId: string
}
