/*
 * Bot 任务驱动：按 Bot 配置间隔定期检测任务并推进。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { getSession, listMessages } from '@modules/chat/main'
import { isTurnRunning, onSessionStatusChange } from '@modules/harness'
import type { SessionStatus } from '@modules/harness/shared'
import {
  BOT_EVENT,
  BOT_INSPECTION_MIN_SECONDS,
  BOT_MAX_CONCURRENT_TASKS,
  BOT_MAX_PROGRESS_FAILURES,
  BOT_MAX_REPLANS,
  BOT_MAX_STEP_ATTEMPTS,
  BOT_INSPECTION_GUARD,
  type BotInspectionStatusDTO,
  type BotTaskDTO
} from '../shared/contracts'
import { isBotEnabled } from './appState'
import { getBot } from './botService'
import { planTask, reviewStep } from './decision'
import { getSettings } from '@modules/settings/settings/main'
import { appendChatReply, appendNotice } from './messageService'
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
/* 已提示过阻塞的会话：避免等待确认期间重复追加 notice */
const blockedSessions = new Set<number>()
/* 会话状态变化订阅：取消函数在停止驱动时调用 */
let unsubscribeStatus: (() => void) | null = null

/* 当前间隔（毫秒） */
function inspectionIntervalOf(): number {
  const seconds = getBot().inspectionIntervalSeconds
  return Math.max(BOT_INSPECTION_MIN_SECONDS, seconds) * 1000
}

/* 任务进度变化只刷新固定任务卡，不再追加对话消息 */
function notifyTask(taskId: number): void {
  botHooks().notifyChanged({ type: 'task', taskId })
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
  /* 停用 Bot 应用时不再安排巡检；重新启用后由 resyncBotSupervisor 拉起 */
  if (!isBotEnabled()) {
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

/* 单次检测：最多同时推进 BOT_MAX_CONCURRENT_TASKS 个任务 */
async function inspect(): Promise<void> {
  if (!running) {
    return
  }
  /* 空巡检同样更新巡检时间：无任务时只走一遍循环，不做任何处理 */
  lastInspectionAt = Date.now()
  try {
    const bot = getBot()
    if (!isBotEnabled() || !bot.providerId || !bot.modelId) {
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

/* 任务完成后的正文汇总结论：落一条对话回复，并携带完成 / 汇总事件 */
async function summarizeTask(taskId: number): Promise<void> {
  const task = getTask(taskId)
  if (!task) {
    return
  }
  const bot = getBot()
  const target = resolveBotChatTarget(bot)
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
  let content = ''
  if (!('error' in target)) {
    try {
      content = (
        await runBotGenerate({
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
      ).trim()
    } catch (error) {
      log.warn(`[bot] 任务总结失败 task=${taskId}`, error)
    }
  }
  const latest = getTask(taskId) ?? task
  const text = content || t('bot.operation.taskSummaryFallback', [task.title, parts.join('\n\n')])
  const message = appendChatReply(text, [
    {
      eventType: BOT_EVENT.taskComplete,
      eventValue: { taskId, total: latest.plan.length, percent: latest.progressPercent }
    },
    {
      eventType: BOT_EVENT.taskSummary,
      eventValue: {
        taskId,
        status: latest.status,
        percent: latest.progressPercent,
        source: content ? 'auto' : 'fallback'
      }
    }
  ])
  botHooks().notifyChanged({ type: 'message', message })
}

/* 任务完成：写终态，先推送结果汇总正文，正文落库后再通知任务卡闪烁消失 */
function completeWithSummary(task: BotTaskDTO): void {
  completeTask(task.id)
  void summarizeTask(task.id).finally(() => notifyTask(task.id))
}

/* 当前巡检收尾后立即推进下一步（让出 inFlight 清理窗口）；巡检仍兜底 */
function deferTaskInspect(taskId: number): void {
  setTimeout(() => runBotTaskNow(taskId), 0)
}

/* 会话状态变化：阻塞提示、终态触发验收、进度及时刷新 */
function handleSessionStatus(sessionId: number, status: SessionStatus): void {
  let target: { taskId: number; stepNo: number } | null = null
  for (const task of listRunnableTasks()) {
    const state = task.progress.find(
      (item) => item.sessionId === sessionId && item.status === 'running'
    )
    if (state) {
      target = { taskId: task.id, stepNo: state.no }
      break
    }
  }
  if (!target) {
    return
  }
  if (status === 'waiting-confirm') {
    notifyTask(target.taskId)
    if (!blockedSessions.has(sessionId)) {
      blockedSessions.add(sessionId)
      const message = appendNotice(t('bot.notice.sessionBlocked', [target.stepNo]))
      botHooks().notifyChanged({ type: 'message', message })
    }
    return
  }
  if (status === 'running') {
    blockedSessions.delete(sessionId)
    notifyTask(target.taskId)
    return
  }
  if (status === 'completed' || status === 'failed' || status === 'aborted') {
    blockedSessions.delete(sessionId)
    notifyTask(target.taskId)
    deferTaskInspect(target.taskId)
  }
}

/* 推进单个任务（一次只做一个动作） */
export async function inspectTask(taskId: number): Promise<void> {
  const task = getTask(taskId)
  if (!task || (task.status !== 'pending' && task.status !== 'running')) {
    return
  }
  const bot = getBot()
  if (!isBotEnabled() || !bot.providerId || !bot.modelId) {
    return
  }
  /* 超时检查：只更新固定任务卡，不追加对话消息 */
  if (task.timeoutMinutes > 0 && task.startedAt) {
    const elapsed = Date.now() - Date.parse(task.startedAt)
    if (elapsed >= task.timeoutMinutes * 60_000) {
      failTask(task.id, null, t('bot.notice.timeoutReason'))
      notifyTask(task.id)
      return
    }
  }
  /* 无计划：先规划 */
  if (task.plan.length === 0) {
    try {
      const steps = await planTask(task)
      initPlan(task.id, steps)
      notifyTask(task.id)
      deferTaskInspect(task.id)
    } catch (error) {
      const count = countProgressFail(task.id)
      if (count >= BOT_MAX_PROGRESS_FAILURES) {
        failTask(task.id, null, (error as Error).message)
        notifyTask(task.id)
      }
    }
    return
  }
  const current = currentStepOf(task)
  if (!current) {
    completeWithSummary(task)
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
      failTask(task.id, current.plan.no, t('bot.error.sessionMissing'))
      notifyTask(task.id)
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
          completeWithSummary(updated)
          return
        }
        notifyTask(task.id)
        deferTaskInspect(task.id)
        return
      }
      if (decision.verdict === 'retry') {
        const summary = decision.reason || decision.progress
        settleRetry(task.id, current.plan.no, summary)
        if (current.state.attempts >= BOT_MAX_STEP_ATTEMPTS) {
          failTask(task.id, current.plan.no, summary || t('bot.notice.retryExceeded'))
          notifyTask(task.id)
        } else {
          notifyTask(task.id)
          deferTaskInspect(task.id)
        }
        return
      }
      if (decision.verdict === 'replan') {
        const summary = decision.progress || decision.reason
        settlePass(task.id, current.plan.no, summary, true)
        const replanCount = applyReplan(task.id, decision.newSteps)
        if (replanCount >= BOT_MAX_REPLANS) {
          failTask(task.id, null, t('bot.notice.replanExceeded'))
          notifyTask(task.id)
        } else {
          notifyTask(task.id)
          deferTaskInspect(task.id)
        }
        return
      }
      failTask(
        task.id,
        current.plan.no,
        decision.reason || t('bot.notice.decisionFailed')
      )
      notifyTask(task.id)
    } catch (error) {
      const count = countProgressFail(task.id)
      if (count >= BOT_MAX_PROGRESS_FAILURES) {
        failTask(task.id, current.plan.no, (error as Error).message)
        notifyTask(task.id)
        return
      }
      notifyTask(task.id)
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
  unsubscribeStatus = onSessionStatusChange(handleSessionStatus)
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
  if (isBotEnabled()) {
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
  if (unsubscribeStatus) {
    unsubscribeStatus()
    unsubscribeStatus = null
  }
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (guardTimer) {
    clearInterval(guardTimer)
    guardTimer = null
  }
  inFlight.clear()
  blockedSessions.clear()
}
