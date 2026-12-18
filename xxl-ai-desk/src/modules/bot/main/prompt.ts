/*
 * Bot 提示词装配：对话上下文、委派、规划 / 验收、记忆压缩。
 * @author xuxueli 2026-12-13
 */

import { listSessionsByProject } from '@modules/chat/main'
import type { SessionDTO } from '@modules/chat/shared'
import { t } from '@modules/common/main/i18n'
import { getAgentById } from '@modules/plugin/agent/main'
import { getProject } from '@modules/plugin/project/main'
import { getProvider } from '@modules/settings/provider/main'
import {
  BOT_EVENT,
  parseBotEventValue,
  type BotDTO,
  type BotMessageDTO,
  type BotProjectBinding,
  type BotTaskDTO,
  type BotTaskPlanStep
} from '../shared/contracts'
import { getTask } from './taskService'

/* 对话上下文每个绑定项目最多展示的会话数：避免会话过多挤占模型上下文 */
const CHAT_SESSION_LIMIT = 20

/* 单个项目绑定展示文案 */
function projectBindingLine(bot: BotDTO, binding: BotProjectBinding): string {
  const project = getProject(binding.projectId)
  const agent = getAgentById(binding.agentId)
  const providerName =
    (binding.providerId
      ? getProvider(binding.providerId)?.name
      : getProvider(bot.providerId)?.name) ?? ''
  const model = binding.modelId || bot.modelId || t('bot.config.defaultModel')
  return t('bot.prompt.projectLine', [
    binding.projectId,
    project?.name ?? t('bot.error.projectMissing'),
    agent?.name ?? t('bot.error.agentMissing'),
    binding.resourcePermission,
    providerName ? `${providerName}/${model}` : model
  ])
}

/* 项目绑定展示文案（规划用，不含会话列表） */
export function projectBindingLines(bot: BotDTO): string {
  return bot.projectBindings.map((binding) => projectBindingLine(bot, binding)).join('\n')
}

/*
 * 对话上下文项目文案：绑定项目 + 其下最近会话（按更新时间倒序）。
 * 会话只能按绑定项目逐个查询，禁止全量读取会话后透传给模型。
 */
export function projectChatLines(bot: BotDTO): string {
  return bot.projectBindings
    .map((binding) => {
      const lines = [projectBindingLine(bot, binding)]
      const projectSessions = listSessionsByProject(binding.projectId).slice(0, CHAT_SESSION_LIMIT)
      if (projectSessions.length === 0) {
        lines.push(`  ${t('bot.prompt.noSessions')}`)
        return lines.join('\n')
      }
      for (const session of projectSessions) {
        lines.push(
          `  ${t('bot.prompt.sessionLine', [
            String(session.id),
            session.title || t('bot.prompt.untitledSession'),
            session.status,
            session.triggerType,
            session.updateTime
          ])}`
        )
      }
      return lines.join('\n')
    })
    .join('\n')
}

/* 任务摘要 */
export function taskInfoText(tasks: BotTaskDTO[]): string {
  if (tasks.length === 0) {
    return t('bot.prompt.noTasks')
  }
  return tasks
    .slice(0, 12)
    .map((task) =>
      t('bot.prompt.taskLine', [
        task.id,
        task.title,
        task.status,
        task.currentStepNo,
        task.plan.length,
        task.progressSummary
      ])
    )
    .join('\n')
}

/* 对话系统提示词 */
export function buildChatSystemPrompt(bot: BotDTO, tasks: BotTaskDTO[]): string {
  return t('bot.prompt.chatSystem', [
    bot.name,
    bot.instruction.trim() || t('bot.prompt.emptyInstruction'),
    bot.memory.trim() || t('bot.prompt.emptyMemory'),
    projectChatLines(bot) || t('bot.prompt.noBindings'),
    taskInfoText(tasks)
  ])
}

/* 创建任务正文兜底：模型省略正文时按工作看板任务详情结构输出 */
export function buildTaskIntro(action: Record<string, unknown>): string {
  const title = String(action.title ?? '').trim() || '-'
  const goal = String(action.goal ?? '').trim() || '-'
  const acceptance = String(action.acceptance ?? '').trim()
  const rawSteps = Array.isArray(action.steps) ? action.steps : []
  const lines = [
    t('bot.prompt.taskIntroTitle', [title]),
    t('bot.prompt.taskIntroGoal', [goal]),
    t('bot.prompt.taskIntroAcceptance', [acceptance || t('bot.prompt.emptyAcceptance')])
  ]
  const stepLines = rawSteps
    .map((item, index) => {
      const source = (item ?? {}) as Record<string, unknown>
      const projectId = Number(source.projectId) || 0
      const projectName = getProject(projectId)?.name ?? String(projectId || '-')
      const stepTitle = String(source.title ?? '').trim() || '-'
      const stepGoal = String(source.goal ?? '').trim() || '-'
      const stepAcceptance = String(source.acceptance ?? '').trim()
      return t('bot.prompt.taskIntroStep', [
        index + 1,
        stepTitle,
        projectName,
        stepGoal,
        stepAcceptance || t('bot.prompt.emptyAcceptance')
      ])
    })
    .filter((line) => line.length > 0)
  if (stepLines.length > 0) {
    lines.push(t('bot.prompt.taskIntroSteps'), ...stepLines)
  }
  return lines.join('\n')
}

/* 创建任务兜底修复：助手声称已创建任务但漏掉 bot-action 时，提取任务结构重试 */
export function buildTaskRepairSystemPrompt(bot: BotDTO): string {
  return t('bot.prompt.repairSystem', [
    projectChatLines(bot) || t('bot.prompt.noBindings')
  ])
}

/* 创建任务兜底修复用户提示词 */
export function buildTaskRepairUserPrompt(userText: string, replyText: string): string {
  return t('bot.prompt.repairUser', [userText, replyText])
}

/* 按会话 ID 查看正文的上下文回填文案 */
export function buildSessionReadPrompt(sessionId: number, transcript: string): string {
  return t('bot.prompt.sessionReadContext', [
    String(sessionId),
    transcript.trim() || t('bot.prompt.sessionEmpty')
  ])
}

/* 助手历史正文补齐其真实执行过的任务创建动作，避免模型只模仿正文而忘记 bot-action */
function assistantHistoryContent(message: BotMessageDTO): string {
  let content = message.content
  for (const event of message.events) {
    if (event.eventType !== BOT_EVENT.taskCreate) {
      continue
    }
    const taskId = Number(parseBotEventValue(event).taskId) || 0
    const task = taskId ? getTask(taskId) : null
    if (!task) {
      continue
    }
    const action = {
      action: 'create_task',
      title: task.title,
      goal: task.goal,
      acceptance: task.acceptance,
      ...(task.timeoutMinutes > 0 ? { timeoutMinutes: task.timeoutMinutes } : {}),
      steps: task.plan.map((step) => ({
        projectId: step.projectId,
        title: step.title,
        goal: step.goal,
        acceptance: step.acceptance
      }))
    }
    content += `\n\n\`\`\`bot-action\n${JSON.stringify(action)}\n\`\`\``
  }
  return content
}

/* 历史消息 → 模型消息；任务同步消息不进入模型上下文 */
export function toChatMessages(
  messages: BotMessageDTO[]
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .filter(
      (item) =>
        (item.role === 'user' || item.role === 'bot') &&
        item.content.trim().length > 0 &&
        (item.role === 'user' ||
          item.events.length === 0 ||
          item.events.some((event) => event.eventType === BOT_EVENT.chatReply))
    )
    .map((item) => ({
      role: item.role === 'user' ? 'user' : 'assistant',
      content: item.role === 'bot' ? assistantHistoryContent(item) : item.content
    }))
}

/* 已完成步骤结果：把前面步骤的进展结论透传给当前步骤，避免信息断层 */
function completedStepsText(task: BotTaskDTO, stepNo: number): string {
  const lines = task.plan
    .filter((plan) => plan.no < stepNo)
    .map((plan) => {
      const state = task.progress.find((item) => item.no === plan.no)
      // 只透传已通过步骤的进展结论，未完成步骤不作为历史结果
      if (!state || state.status !== 'success') {
        return ''
      }
      return t('bot.prompt.completedStep', [
        plan.no,
        plan.title,
        state.progress.trim() || t('bot.prompt.noFeedback')
      ])
    })
    .filter((line) => line.length > 0)
  return lines.join('\n') || t('bot.prompt.noFeedback')
}

/* 委派提示词 */
export function buildDelegationPrompt(
  task: BotTaskDTO,
  step: BotTaskPlanStep,
  session: SessionDTO,
  previousFeedback: string
): string {
  const project = getProject(session.projectId)
  const agent = getAgentById(session.agentId)
  return t('bot.prompt.delegation', [
    task.title,
    task.goal,
    task.acceptance || t('bot.prompt.emptyAcceptance'),
    `${step.no}/${task.plan.length}`,
    project?.name ?? String(session.projectId),
    agent?.name ?? String(session.agentId),
    session.resourcePermission,
    step.title,
    step.goal,
    step.acceptance || t('bot.prompt.emptyAcceptance'),
    previousFeedback.trim() || t('bot.prompt.noFeedback'),
    completedStepsText(task, step.no)
  ])
}

/* 规划系统提示词 */
export function buildPlanSystemPrompt(): string {
  return t('bot.prompt.planSystem')
}

/* 规划用户提示词 */
export function buildPlanUserPrompt(task: BotTaskDTO, bot: BotDTO): string {
  return t('bot.prompt.planUser', [
    task.title,
    task.goal,
    task.acceptance || t('bot.prompt.emptyAcceptance'),
    projectBindingLines(bot) || t('bot.prompt.noBindings'),
    String(20)
  ])
}

/* 验收系统提示词 */
export function buildReviewSystemPrompt(): string {
  return t('bot.prompt.reviewSystem')
}

/* 验收用户提示词 */
export function buildReviewUserPrompt(
  task: BotTaskDTO,
  step: BotTaskPlanStep,
  sessionOutput: string,
  attempts: number,
  previousFeedback: string
): string {
  return t('bot.prompt.reviewUser', [
    task.title,
    task.goal,
    task.acceptance || t('bot.prompt.emptyAcceptance'),
    `${step.no}/${task.plan.length}`,
    step.title,
    step.goal,
    step.acceptance || t('bot.prompt.emptyAcceptance'),
    String(attempts),
    previousFeedback.trim() || t('bot.prompt.noFeedback'),
    sessionOutput
  ])
}

/* 任务总结系统提示词 */
export function buildTaskSummarySystemPrompt(): string {
  return t('bot.prompt.summarySystem')
}

/* 任务总结用户提示词 */
export function buildTaskSummaryUserPrompt(task: BotTaskDTO, stepsText: string): string {
  return t('bot.prompt.summaryUser', [
    task.title,
    task.goal,
    task.acceptance || t('bot.prompt.emptyAcceptance'),
    stepsText
  ])
}

/* 记忆压缩系统提示词 */
export function buildMemorySystemPrompt(): string {
  return t('bot.prompt.memorySystem')
}

/* 记忆压缩用户提示词 */
export function buildMemoryUserPrompt(oldMemory: string, transcript: string): string {
  return t('bot.prompt.memoryUser', [
    oldMemory.trim() || t('bot.prompt.emptyMemory'),
    transcript
  ])
}
