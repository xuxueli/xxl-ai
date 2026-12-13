/*
 * Bot 委派：按步骤项目绑定创建 Agent 会话并驱动一轮执行。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { createSession, getSession } from '@modules/chat/main'
import { runTurn } from '@modules/harness'
import { getAgentById } from '@modules/plugin/agent/main'
import { getProject } from '@modules/plugin/project/main'
import type { BotDTO, BotTaskDTO, BotTaskPlanStep, BotTaskStepProgress } from '../shared/contracts'
import { BOT_EVENT } from '../shared/contracts'
import { botHooks } from './hooks'
import { appendOperation } from './messageService'
import { failTask, startAttempt } from './taskService'
import { resolveBotTarget } from './modelTarget'
import { buildDelegationPrompt } from './prompt'

/* 解析项目绑定 */
function bindingOf(bot: BotDTO, projectId: number) {
  return bot.projectBindings.find((item) => item.projectId === projectId) ?? null
}

/* 委派一个步骤 */
export function delegateStep(
  bot: BotDTO,
  task: BotTaskDTO,
  plan: BotTaskPlanStep,
  state: BotTaskStepProgress
): void {
  const binding = bindingOf(bot, plan.projectId)
  if (!binding) {
    failTask(
      task.id,
      plan.no,
      t('bot.error.projectNotBound', [plan.projectId])
    )
    botHooks().notifyChanged({ type: 'task', taskId: task.id })
    return
  }
  if (!getProject(binding.projectId)) {
    failTask(task.id, plan.no, t('bot.error.projectMissing'))
    botHooks().notifyChanged({ type: 'task', taskId: task.id })
    return
  }
  if (!getAgentById(binding.agentId)) {
    failTask(task.id, plan.no, t('bot.error.agentMissing'))
    botHooks().notifyChanged({ type: 'task', taskId: task.id })
    return
  }
  const target = resolveBotTarget(bot, binding)
  if ('error' in target) {
    failTask(task.id, plan.no, target.error)
    botHooks().notifyChanged({ type: 'task', taskId: task.id })
    return
  }
  const project = getProject(binding.projectId)
  /* 重试复用上一次的子会话，保留执行上下文；会话缺失或项目/Agent 变更时新建 */
  const previous = state.sessionId ? getSession(state.sessionId) : null
  const reusable =
    previous &&
    previous.projectId === binding.projectId &&
    previous.agentId === binding.agentId
      ? previous
      : null
  const session =
    reusable ??
    createSession({
      title: t('bot.session.stepTitle', [task.title, plan.no, project?.name ?? '']),
      projectId: binding.projectId,
      agentId: binding.agentId,
      providerId: target.provider.id,
      modelId: target.modelId,
      reasoningLevel: binding.reasoningLevel,
      resourcePermission: binding.resourcePermission,
      triggerType: 'bot'
    })
  startAttempt(task.id, plan.no, session.id)
  botHooks().notifySessionChanged(session.id)
  botHooks().notifyChanged({ type: 'task', taskId: task.id })
  /* 首次委派或新建会话时发分配卡；重试复用会话由验收失败时发重试卡，避免重复 */
  if (state.attempts === 0 || !reusable) {
    const message = appendOperation(
      BOT_EVENT.taskDispatch,
      {
        taskId: task.id,
        stepNo: plan.no,
        projectId: binding.projectId,
        agentId: binding.agentId,
        sessionId: session.id
      },
      t('bot.operation.taskDispatch', [plan.no, project?.name ?? ''])
    )
    botHooks().notifyChanged({ type: 'message', message })
  }
  const prompt = buildDelegationPrompt(task, plan, binding, state.progress)
  void runTurn({ sessionId: session.id, text: prompt }).catch((error) => {
    log.error(`[bot] 委派会话执行失败 task=${task.id} session=${session.id}`, error)
  })
}
