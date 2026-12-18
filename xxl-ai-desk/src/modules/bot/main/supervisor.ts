/*
 * Bot 任务驱动：按 Bot 配置间隔定期检测任务并推进。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { getSession, listMessages } from '@modules/chat/main'
import { isTurnRunning } from '@modules/harness'
import {
  BOT_EVENT,
  BOT_INSPECTION_MIN_SECONDS,
  BOT_MAX_CONCURRENT_TASKS,
  BOT_MAX_PROGRESS_FAILURES,
  BOT_MAX_REPLANS,
  BOT_MAX_STEP_ATTEMPTS,
  BOT_INSPECTION_GUARD,
  type BotEventType,
  type BotInspectionStatusDTO,
  type BotTaskDTO
} from '../shared/contracts'
import { getBot } from './botService'
import { planTask, reviewStep } from './decision'
import { getSettings } from '@modules/settings/settings/main'
import { appendOperation } from './messageService'
import { resolveBotChatTarget } from './modelTarget'
import { runBotGenerate } from './runtime'
import { buildTaskSummarySystemPrompt, buildTaskSummaryUserPrompt } from './prompt'
import { delegateStep } from './delegation'
import { botHooks } from './hooks'
import {
  applyReplan,
  failTask,
  completeTask,
  countProgressFail,
  currentStepOf,
  getTask,
  initPlan,
  listRunnableTasks,
  settlePass,
  settleRetry
} from './taskService'

/* 驱动状态 */
let running = false
let timer: ReturnType<typeof setTimeout> | null = null
let guardTimer: ReturnType<typeof setInterval> | null = null
let generation = 0
let lastInspectionAt = 0
let nextInspectionAt = 0
const inFlight = new Set<number>()

/* 当前间隔（毫秒） */
function inspectionIntervalOf(): number {
  const seconds = getBot().inspectionIntervalSeconds
  return Math.max(BOT_INSPECTION_MIN_SECONDS, seconds) * 1000
}

/*
 * 推送巡检同步消息：立即生成一条 Bot 消息，
 * event_json 记录操作类型与关键信息（任务 / 步骤 / 次数 / 原因）。
 */
function pushOperation(
  task: BotTaskDTO,
  eventType: BotEventType,
  detail: Record<string, unknown>,
  content: string
): void {
  const message = appendOperation(eventType, { taskId: task.id, ...detail }, content)
  botHooks().notifyChanged({ type: 'message', message })
  botHooks().notifyChanged({ type: 'task', taskId: task.id })
}

/* 安排下一次检测 */
function schedule(delay?: number): void {
  if (!running) {
    return
  }
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  /* 关闭 Bot 时不再安排巡检；重新启用后由 resyncBotSupervisor 拉起 */
  if (!getBot().enabled) {
    nextInspectionAt = 0
    return
  }
  const wait = delay ?? inspectionIntervalOf()
  const gen = ++generation
  nextInspectionAt = Date.now() + wait
  timer = setTimeout(() => {
    if (gen !== generation) {
      return
    }
    timer = null
    nextInspectionAt = 0
    void inspect()
  }, wait)
}

/* 单次检测：最多同时推进 2 个任务 */
async function inspect(): Promise<void> {
  if (!running) {
    return
  }
  /* 空巡检同样更新巡检时间：无任务时只走一遍循环，不做任何处理 */
  lastInspectionAt = Date.now()
  try {
    const bot = getBot()
    if (!bot.enabled || !bot.providerId || !bot.modelId) {
      schedule()
      return
    }
    let count = 0
    for (const task of listRunnableTasks()) {
      if (count >= BOT_MAX_CONCURRENT_TASKS) {
        break
      }
      if (inFlight.has(task.id)) {
        continue
      }
      count += 1
      inFlight.add(task.id)
      void inspectTask(task.id)
        .catch((error) => log.error(`[bot] 任务推进失败 task=${task.id}`, error))
        .finally(() => inFlight.delete(task.id))
    }
  } finally {
    schedule()
  }
}

/* 判断是否全部完成 */
function allCompleted(task: BotTaskDTO): boolean {
  return task.plan.length > 0 && currentStepOf(task) === null
}

/* 读取会话最终助手正文 */
function sessionOutputOf(sessionId: number): string {
  const messages = listMessages(sessionId)
    .filter((item) => item.role === 'assistant' && item.content.trim())
    .map((item) => item.content.trim())
  return messages.at(-1) ?? ''
}

/* 任务完成后的汇总结论 */
async function summarizeTask(taskId: number): Promise<void> {
  const task = getTask(taskId)
  if (!task) {
    return
  }
  const bot = getBot()
  const target = resolveBotChatTarget(bot)
  if ('error' in target) {
    return
  }
  const parts: string[] = []
  for (const step of task.plan) {
    const state = task.progress.find((item) => item.no === step.no)
    let output = state?.progress ?? ''
    if (state?.sessionId) {
      const session = getSession(state.sessionId)
      if (session) {
        output = sessionOutputOf(state.sessionId) || output
      }
    }
    parts.push(
      t('bot.prompt.summaryStep', [step.no, step.title, output || t('bot.prompt.noFeedback')])
    )
  }
  try {
    const content = await runBotGenerate({
      provider: target.provider,
      modelId: target.modelId,
      reasoningLevel: bot.reasoningLevel,
      systemPrompt: buildTaskSummarySystemPrompt(),
      userContent: buildTaskSummaryUserPrompt(task, parts.join('\n\n')),
      language: getSettings().language,
      temperature: 0.2,
      maxTokens: 2000,
      timeoutMs: 120_000
    })
    if (content.trim()) {
      const latest = getTask(taskId) ?? task
      const message = appendOperation(
        BOT_EVENT.taskSummary,
        { taskId, status: latest.status, percent: latest.progressPercent, source: 'auto' },
        content.trim()
      )
      botHooks().notifyChanged({ type: 'message', message })
    }
  } catch (error) {
    log.warn(`[bot] 任务总结失败 task=${taskId}`, error)
  }
}

/* 任务完成：写终态，推完成卡，再生成汇总结论 */
function completeWithCard(task: BotTaskDTO): void {
  completeTask(task.id)
  const latest = getTask(task.id) ?? task
  pushOperation(
    latest,
    BOT_EVENT.taskComplete,
    { total: latest.plan.length, percent: 100 },
    t('bot.operation.taskComplete', [latest.plan.length])
  )
  void summarizeTask(task.id)
}

/* 推进单个任务（一次只做一个动作） */
export async function inspectTask(taskId: number): Promise<void> {
  const task = getTask(taskId)
  if (!task || (task.status !== 'pending' && task.status !== 'running')) {
    return
  }
  const bot = getBot()
  if (!bot.enabled || !bot.providerId || !bot.modelId) {
    return
  }
  /* 超时检查 */
  if (task.timeoutMinutes > 0 && task.startedAt) {
    const elapsed = Date.now() - Date.parse(task.startedAt)
    if (elapsed >= task.timeoutMinutes * 60_000) {
      failTask(task.id, null, t('bot.notice.timeoutReason'))
      pushOperation(
        task,
        BOT_EVENT.taskTimeout,
        { timeoutMinutes: task.timeoutMinutes },
        t('bot.operation.taskTimeout', [task.timeoutMinutes])
      )
      return
    }
  }
  /* 无计划：先规划 */
  if (task.plan.length === 0) {
    try {
      const steps = await planTask(task)
      initPlan(task.id, steps)
      botHooks().notifyChanged({ type: 'task', taskId: task.id })
    } catch (error) {
      const count = countProgressFail(task.id)
      if (count >= BOT_MAX_PROGRESS_FAILURES) {
        const reason = (error as Error).message
        failTask(task.id, null, reason)
        pushOperation(
          task,
          BOT_EVENT.taskFail,
          { stage: 'plan', reason },
          t('bot.operation.taskFail', [reason])
        )
      }
    }
    return
  }
  const current = currentStepOf(task)
  if (!current) {
    completeWithCard(task)
    return
  }
  /* 待执行：委派，本轮会话结束后立即推进验收（巡检仍作兜底） */
  if (current.state.status === 'pending') {
    delegateStep(bot, task, current.plan, current.state, () => runBotTaskNow(task.id))
    return
  }
  /* 执行中：等待或验收 */
  if (current.state.status === 'running') {
    if (!current.state.sessionId) {
      delegateStep(bot, task, current.plan, current.state, () => runBotTaskNow(task.id))
      return
    }
    if (isTurnRunning(current.state.sessionId)) {
      return
    }
    const session = getSession(current.state.sessionId)
    if (!session) {
      const reason = t('bot.error.sessionMissing')
      failTask(task.id, current.plan.no, reason)
      pushOperation(
        task,
        BOT_EVENT.taskFail,
        { stepNo: current.plan.no, reason },
        t('bot.operation.taskFail', [reason])
      )
      return
    }
    try {
      const decision = await reviewStep(
        task,
        current.plan,
        current.state,
        sessionOutputOf(current.state.sessionId)
      )
      if (decision.verdict === 'pass') {
        const summary = decision.progress || decision.reason
        settlePass(task.id, current.plan.no, summary)
        const updated = getTask(task.id) ?? task
        if (allCompleted(updated)) {
          completeWithCard(updated)
          return
        }
        pushOperation(
          updated,
          BOT_EVENT.taskProgress,
          {
            status: updated.status,
            stepNo: current.plan.no,
            stepStatus: 'success',
            completed: updated.progress.filter((item) => item.status === 'success').length,
            total: updated.plan.length,
            percent: updated.progressPercent
          },
          t('bot.operation.taskProgress', [
            current.plan.no,
            updated.progress.filter((item) => item.status === 'success').length,
            updated.plan.length
          ])
        )
        return
      }
      if (decision.verdict === 'retry') {
        const summary = decision.reason || decision.progress
        settleRetry(task.id, current.plan.no, summary)
        if (current.state.attempts >= BOT_MAX_STEP_ATTEMPTS) {
          const reason = summary || t('bot.notice.retryExceeded')
          failTask(task.id, current.plan.no, reason)
          pushOperation(
            task,
            BOT_EVENT.taskFail,
            { stepNo: current.plan.no, attempts: current.state.attempts, reason },
            t('bot.operation.taskFail', [reason])
          )
        } else {
          pushOperation(
            task,
            BOT_EVENT.taskRetry,
            {
              scope: 'step',
              stepNo: current.plan.no,
              attempts: current.state.attempts,
              reason: summary,
              sessionId: current.state.sessionId
            },
            t('bot.operation.taskRetryStep', [current.plan.no, current.state.attempts, summary])
          )
        }
        return
      }
      if (decision.verdict === 'replan') {
        const summary = decision.progress || decision.reason
        settlePass(task.id, current.plan.no, summary, true)
        const replanCount = applyReplan(task.id, decision.newSteps)
        if (replanCount >= BOT_MAX_REPLANS) {
          const reason = t('bot.notice.replanExceeded')
          failTask(task.id, null, reason)
          pushOperation(
            task,
            BOT_EVENT.taskFail,
            { stage: 'replan', replanCount, reason },
            t('bot.operation.taskFail', [reason])
          )
        } else {
          pushOperation(
            task,
            BOT_EVENT.taskReplan,
            { replanCount, newSteps: decision.newSteps.length },
            t('bot.operation.taskReplan', [decision.newSteps.length])
          )
        }
        return
      }
      const failedSummary = decision.reason || t('bot.notice.decisionFailed')
      failTask(task.id, current.plan.no, failedSummary)
      pushOperation(
        task,
        BOT_EVENT.taskFail,
        { stepNo: current.plan.no, reason: failedSummary },
        t('bot.operation.taskFail', [failedSummary])
      )
    } catch (error) {
      const count = countProgressFail(task.id)
      if (count >= BOT_MAX_PROGRESS_FAILURES) {
        const reason = (error as Error).message
        failTask(task.id, current.plan.no, reason)
        pushOperation(
          task,
          BOT_EVENT.taskFail,
          { stepNo: current.plan.no, reason },
          t('bot.operation.taskFail', [reason])
        )
        return
      }
      botHooks().notifyChanged({ type: 'task', taskId: task.id })
    }
  }
}

/* 立即推进指定任务（创建 / 恢复 / 重试后调用） */
export function runBotTaskNow(taskId: number): void {
  if (!running) {
    return
  }
  if (inFlight.has(taskId)) {
    return
  }
  inFlight.add(taskId)
  void inspectTask(taskId)
    .catch((error) => log.error(`[bot] 立即推进失败 task=${taskId}`, error))
    .finally(() => inFlight.delete(taskId))
}

/* 启动驱动 */
export function startBotSupervisor(): void {
  if (running) {
    return
  }
  running = true
  lastInspectionAt = 0
  void inspect()
  guardTimer = setInterval(() => {
    if (!running) {
      return
    }
    const interval = inspectionIntervalOf()
    if (Date.now() - lastInspectionAt > interval + BOT_INSPECTION_GUARD * 3) {
      void inspect()
    }
  }, BOT_INSPECTION_GUARD)
}

/* 配置变化后重排下一次检测 */
export function resyncBotSupervisor(): void {
  if (!running) {
    return
  }
  if (getBot().enabled) {
    void inspect()
  } else {
    schedule()
  }
}

/* 巡检运行状态：配置页展示上次 / 下次巡检时间 */
export function getBotInspectionStatus(): BotInspectionStatusDTO {
  return {
    lastRunAt: lastInspectionAt ? new Date(lastInspectionAt).toISOString() : '',
    nextRunAt: nextInspectionAt ? new Date(nextInspectionAt).toISOString() : ''
  }
}

/* 停止驱动 */
export function disposeBotSupervisor(): void {
  running = false
  generation += 1
  lastInspectionAt = 0
  nextInspectionAt = 0
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (guardTimer) {
    clearInterval(guardTimer)
    guardTimer = null
  }
  inFlight.clear()
}
