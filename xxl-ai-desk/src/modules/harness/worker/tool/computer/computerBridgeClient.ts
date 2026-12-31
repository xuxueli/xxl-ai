/*
 * Computer Use 工具桥接（worker 侧）：持有动作回调并统一转发到主进程执行。
 *   - 回调由运行时 worker 启动时注入，工具只依赖本模块，不感知进程通信；
 *   - 动作失败统一转成可回填模型的结果，避免异常穿透工具执行。
 *
 * @author xuxueli 2026-12-31
 */

import type { ComputerAction, ComputerResult } from '@modules/plugin/computer/shared'
import { tr, type ToolContext } from '../toolkit'

/* 动作回调（worker 注入）：请求主进程执行桌面动作并回传结果 */
let computerActionInvoker:
  | ((sessionId: number, action: ComputerAction) => Promise<ComputerResult>)
  | null = null

/* 注入动作回调（运行时进程启动时调用一次） */
export function setComputerActionInvoker(
  invoker: (sessionId: number, action: ComputerAction) => Promise<ComputerResult>
): void {
  computerActionInvoker = invoker
}

/* 调用桌面动作并统一处理不可用场景 */
export async function runComputerAction(
  context: ToolContext,
  action: ComputerAction
): Promise<ComputerResult> {
  if (!computerActionInvoker) {
    return { ok: false, error: tr(context, 'computer.action.unavailable') }
  }
  try {
    return await computerActionInvoker(context.sessionId, action)
  } catch (error) {
    return {
      ok: false,
      error: tr(context, 'computer.action.failed', [(error as Error).message])
    }
  }
}
