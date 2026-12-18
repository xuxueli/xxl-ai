/*
 * Bot 项目会话统筹：按绑定项目创建会话、校验会话归属与驱动对话。
 *   - 会话沿用项目绑定的 Agent / 模型预设 / 权限；
 *   - 触发来源固定为 bot，保持 Bot 会话自主决策语义。
 * @author xuxueli 2026-12-19
 */

import { t } from '@modules/common/main/i18n'
import { createSession, getSession, listMessages } from '@modules/chat/main'
import type { SessionDTO } from '@modules/chat/shared'
import { getAgentById } from '@modules/plugin/agent/main'
import { getProject } from '@modules/plugin/project/main'
import {
  BOT_SESSION_READ_MAX_CHARS,
  type BotDTO,
  type BotProjectBinding,
  type BotTaskDTO,
  type BotTaskPlanStep,
  type BotTaskStepProgress
} from '../shared/contracts'
import { resolveBotTarget } from './modelTarget'

/* 绑定项目校验：绑定存在、项目存在、Agent 存在 */
function requireBinding(
  bot: BotDTO,
  projectId: number
): { binding: BotProjectBinding; projectName: string } {
  const binding = bot.projectBindings.find((item) => item.projectId === projectId)
  if (!binding) {
    throw new Error(t('bot.error.projectNotBound', [projectId]))
  }
  const project = getProject(binding.projectId)
  if (!project) {
    throw new Error(t('bot.error.projectMissing'))
  }
  if (!getAgentById(binding.agentId)) {
    throw new Error(t('bot.error.agentMissing'))
  }
  return { binding, projectName: project.name }
}

/* 按绑定配置创建 Bot 会话（沿用 Agent / 模型 / 权限，触发来源固定 bot） */
function createBoundSessionRecord(
  binding: BotProjectBinding,
  target: { provider: { id: number }; modelId: string },
  title: string
): SessionDTO {
  return createSession({
    title: title.trim(),
    projectId: binding.projectId,
    agentId: binding.agentId,
    providerId: target.provider.id,
    modelId: target.modelId,
    reasoningLevel: binding.reasoningLevel,
    resourcePermission: binding.resourcePermission,
    triggerType: 'bot'
  })
}

/* 在绑定项目下新建会话（沿用绑定的 Agent / 模型 / 权限） */
export function createBoundSession(
  bot: BotDTO,
  projectId: number,
  title = ''
): SessionDTO {
  const { binding } = requireBinding(bot, projectId)
  const target = resolveBotTarget(bot, binding)
  if ('error' in target) {
    throw new Error(target.error)
  }
  return createBoundSessionRecord(binding, target, title)
}

/* 查找任务内同项目可复用会话：当前步骤会话优先，其次同任务历史步骤会话 */
function reusableTaskSession(
  task: BotTaskDTO,
  state: BotTaskStepProgress,
  binding: BotProjectBinding
): SessionDTO | null {
  const candidateIds: number[] = []
  if (state.sessionId) {
    candidateIds.push(state.sessionId)
  }
  for (let index = task.progress.length - 1; index >= 0; index -= 1) {
    const sessionId = task.progress[index].sessionId
    if (sessionId && !candidateIds.includes(sessionId)) {
      candidateIds.push(sessionId)
    }
  }
  for (const sessionId of candidateIds) {
    const session = getSession(sessionId)
    if (session && session.projectId === binding.projectId && session.agentId === binding.agentId) {
      return session
    }
  }
  return null
}

/* 解析任务步骤会话：同项目优先复用历史会话，缺失时按绑定配置新建 */
export function resolveTaskSession(
  bot: BotDTO,
  task: BotTaskDTO,
  step: BotTaskPlanStep,
  state: BotTaskStepProgress
): { session: SessionDTO; projectName: string; reused: boolean } {
  const { binding, projectName } = requireBinding(bot, step.projectId)
  const target = resolveBotTarget(bot, binding)
  if ('error' in target) {
    throw new Error(target.error)
  }
  const reusable = reusableTaskSession(task, state, binding)
  if (reusable) {
    return { session: reusable, projectName, reused: true }
  }
  const title = t('bot.session.stepTitle', [task.title, step.no, projectName])
  return {
    session: createBoundSessionRecord(binding, target, title),
    projectName,
    reused: false
  }
}

/* 校验会话存在且归属 Bot 绑定项目，返回会话与项目名 */
export function requireBoundSession(
  bot: BotDTO,
  sessionId: number
): { session: SessionDTO; projectName: string } {
  if (!sessionId) {
    throw new Error(t('bot.error.sessionMissing'))
  }
  const session = getSession(sessionId)
  if (!session) {
    throw new Error(t('bot.error.sessionMissing'))
  }
  const binding = bot.projectBindings.find((item) => item.projectId === session.projectId)
  if (!binding) {
    throw new Error(t('bot.error.projectNotBound', [session.projectId]))
  }
  const project = getProject(session.projectId)
  if (!project) {
    throw new Error(t('bot.error.projectMissing'))
  }
  return { session, projectName: project.name }
}

/* 读取绑定项目会话的正文（可见的用户 / 助手消息）；超长时保留最近部分 */
export function readBoundSessionTranscript(bot: BotDTO, sessionId: number): string {
  const { session } = requireBoundSession(bot, sessionId)
  const lines = listMessages(session.id)
    .filter(
      (item) =>
        item.visible &&
        (item.role === 'user' || item.role === 'assistant') &&
        item.content.trim().length > 0
    )
    .map((item) => {
      const role =
        item.role === 'user'
          ? t('bot.prompt.sessionRoleUser')
          : t('bot.prompt.sessionRoleAssistant')
      return `${role}: ${item.content.trim()}`
    })
  const text = lines.join('\n\n')
  if (text.length <= BOT_SESSION_READ_MAX_CHARS) {
    return text
  }
  return `${t('bot.prompt.sessionTruncated')}\n${text.slice(-BOT_SESSION_READ_MAX_CHARS)}`
}
