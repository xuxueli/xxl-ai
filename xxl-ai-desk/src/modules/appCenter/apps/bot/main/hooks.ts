/*
 * Bot 运行时钩子：由 IPC 组合根注入渲染层推送与会话列表刷新。
 * @author xuxueli 2026-12-13
 */

import type { BotChangedEvent } from '../shared/contracts'

/* 运行时钩子 */
export interface BotRuntimeHooks {
  notifyChanged(event: BotChangedEvent): void
  notifySessionChanged(sessionId: number): void
}

let hooks: BotRuntimeHooks | null = null

/* 注册钩子 */
export function configureBotRuntime(next: BotRuntimeHooks): void {
  hooks = next
}

/* 读取钩子（未注册时抛错，暴露启动顺序问题） */
export function botHooks(): BotRuntimeHooks {
  if (!hooks) {
    throw new Error('Bot runtime hooks are not configured')
  }
  return hooks
}
