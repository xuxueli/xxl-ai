/*
 * Bot 委派：按步骤项目解析复用会话并驱动一轮执行，结束后立即触发验收。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { runTurn } from '@modules/harness'
import type {
  BotDTO,
  BotTaskDTO,
  BotTaskPlanStep,
  BotTaskStepProgress
} from '../shared/contracts'
import { botHooks } from './hooks'
import { failTask, startAttempt } from './taskService'
import { buildDelegationPrompt } from './prompt'
import { resolveTaskSession } from './projectSession'

/* 委派一个步骤；onTurnSettled 在本轮 runTurn 结束后回调，用于立即触发验收 */
export function delegateStep(
  bot: BotDTO,
  task: BotTaskDTO,
  plan: BotTaskPlanStep,
  state: BotTaskStepProgress,
  onTurnSettled: () => void
): void {
  let resolved: ReturnType<typeof resolveTaskSession>
  try {
    resolved = resolveTaskSession(bot, task, plan, state)
  } catch (error) {
    failTask(task.id, plan.no, (error as Error).message)
    botHooks().notifyChanged({ type: 'task', taskId: task.id })
    return
  }
  const { session } = resolved
  startAttempt(task.id, plan.no, session.id)
  botHooks().notifySessionChanged(session.id)
  botHooks().notifyChanged({ type: 'task', taskId: task.id })
  const prompt = buildDelegationPrompt(task, plan, session, state.progress)
  void runTurn({ sessionId: session.id, text: prompt })
    .catch((error) => {
      log.error(`[bot] 委派会话执行失败 task=${task.id} session=${session.id}`, error)
    })
    .finally(onTurnSettled)
}
