/*
 * Harness 人机交互契约：询问用户与权限审批的请求 / 结果 / 推送载荷。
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
  /* 审批只覆盖写入 / 命令：读取已在沙箱内直接放行 */
  action: 'write' | 'command'
  paths: string[]
  root: string
  command?: string
}

/* 交互类型：询问用户作答 / 权限审批 */
type InteractionRequestType = 'question' | 'approval'

interface InteractionBase {
  type: InteractionRequestType
  title: string
  message?: string
}

export interface QuestionInteractionRequest extends InteractionBase {
  type: 'question'
  options: InteractionOption[]
  multiple: boolean
  allowOther: boolean
  round?: number
  total?: number
}

export interface ApprovalInteractionRequest extends InteractionBase {
  type: 'approval'
  permission: InteractionPermission
}

export type InteractionRequest = QuestionInteractionRequest | ApprovalInteractionRequest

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
