/*
 * Bot 任务服务：任务定义、计划、步骤进度、状态与命令。
 *   - 每步骤只维护一个 sessionId；
 *   - status 独立列；当前步骤 / 百分比 / 摘要由 DTO 派生；
 *   - 计划与步骤进度均为 JSON 数组，读写只在本文件内完成；
 *   - 连续处理失败 / 连续重规划次数为独立列。
 * @author xuxueli 2026-12-13
 */

import { desc, eq, inArray } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { getProject } from '@modules/plugin/project/main'
import {
  BOT_MAX_STEPS,
  type BotTaskCommand,
  type BotTaskDTO,
  type BotTaskPlanStep,
  type BotTaskStatus,
  type BotTaskStepProgress
} from '../shared/contracts'
import { botTaskTable } from './schema'

type BotTaskRow = typeof botTaskTable.$inferSelect

/* JSON 解析：失败回退 */
function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw || '') as T
  } catch {
    return fallback
  }
}

/* 归一计划 */
function normalizePlan(raw: unknown): BotTaskPlanStep[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const list: BotTaskPlanStep[] = []
  raw.slice(0, BOT_MAX_STEPS).forEach((item, index) => {
    if (!item || typeof item !== 'object') {
      return
    }
    const source = item as Partial<BotTaskPlanStep>
    const sessionId = Number(source.sessionId) || 0
    list.push({
      no: index + 1,
      projectId: Number(source.projectId) || 0,
      title: String(source.title ?? '').trim(),
      goal: String(source.goal ?? '').trim(),
      acceptance: String(source.acceptance ?? '').trim(),
      ...(sessionId > 0 ? { sessionId } : {})
    })
  })
  return list
}

/* 归一步骤进度 */
function normalizeProgress(raw: unknown): BotTaskStepProgress[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.map((item) => {
    const source = (item ?? {}) as Partial<BotTaskStepProgress>
    return {
      no: Number(source.no) || 0,
      status:
        source.status === 'running' ||
        source.status === 'success' ||
        source.status === 'failed'
          ? source.status
          : 'pending',
      progress: String(source.progress ?? ''),
      attempts: Number(source.attempts) || 0,
      sessionId: Number(source.sessionId) || 0
    }
  })
}

/* 旧状态归一：blocked → failed，paused → cancelled（暂停命令已移除） */
function normalizeStatus(raw: string): BotTaskStatus {
  if (raw === 'blocked') {
    return 'failed'
  }
  if (raw === 'paused') {
    return 'cancelled'
  }
  return raw as BotTaskStatus
}

/* 行 → DTO（派生当前步骤 / 百分比 / 摘要 / 会话 / 项目） */
export function toTaskDTO(row: BotTaskRow): BotTaskDTO {
  const plan = normalizePlan(parseJson(row.planJson, []))
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const total = plan.length
  const success = progress.filter((item) => item.status === 'success').length
  const pending = plan.find((step) => {
    const state = progress.find((item) => item.no === step.no)
    return state?.status !== 'success'
  })
  const currentStepNo = total === 0 ? 0 : pending ? pending.no : total
  const progressPercent = total === 0 ? 0 : Math.round((success / total) * 100)
  const currentTitle = pending?.title ?? ''
  const currentProject = pending ? getProject(pending.projectId)?.name ?? '' : ''
  const progressSummary =
    total === 0
      ? t('bot.task.notPlanned')
      : success === total
        ? t('bot.task.progressDone', [success, total])
        : t('bot.task.progressSummary', [
            success,
            total,
            currentStepNo,
            currentTitle,
            currentProject
          ])
  return {
    id: row.id,
    title: row.title,
    goal: row.goal,
    acceptance: row.acceptance,
    plan,
    progress,
    progressFailCount: row.progressFailCount,
    replanCount: row.replanCount,
    status: normalizeStatus(row.status),
    currentStepNo,
    progressPercent,
    progressSummary,
    sessionIds: progress.map((item) => item.sessionId).filter((id) => id > 0),
    projectIds: [...new Set(plan.map((item) => item.projectId).filter((id) => id > 0))],
    timeoutMinutes: row.timeoutMinutes,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 读取任务行 */
function loadRow(id: number): BotTaskRow | null {
  return getDb().select().from(botTaskTable).where(eq(botTaskTable.id, id)).get() ?? null
}

/* 读取任务 */
export function getTask(id: number): BotTaskDTO | null {
  const row = loadRow(id)
  return row ? toTaskDTO(row) : null
}

/* 任务列表（最近更新优先） */
export function listTasks(): BotTaskDTO[] {
  return getDb()
    .select()
    .from(botTaskTable)
    .orderBy(desc(botTaskTable.updateTime))
    .all()
    .map(toTaskDTO)
}

/* 可推进任务 */
export function listRunnableTasks(): BotTaskDTO[] {
  return getDb()
    .select()
    .from(botTaskTable)
    .where(inArray(botTaskTable.status, ['pending', 'running']))
    .orderBy(botTaskTable.id)
    .all()
    .map(toTaskDTO)
}

/* 创建任务 */
export function createTask(input: {
  title: string
  goal: string
  acceptance: string
  timeoutMinutes?: number
}): BotTaskDTO {
  const title = input.title.trim()
  const goal = input.goal.trim()
  if (!title) {
    throw new Error(t('bot.error.taskTitleRequired'))
  }
  if (!goal) {
    throw new Error(t('bot.error.taskGoalRequired'))
  }
  const timeoutMinutes = Math.max(0, Math.trunc(Number(input.timeoutMinutes) || 0))
  const now = new Date().toISOString()
  const inserted = getDb()
    .insert(botTaskTable)
    .values({
      title,
      goal,
      acceptance: input.acceptance.trim(),
      planJson: '[]',
      progressJson: '[]',
      progressFailCount: 0,
      replanCount: 0,
      status: 'pending',
      timeoutMinutes,
      startedAt: '',
      endedAt: '',
      addTime: now,
      updateTime: now
    })
    .returning({ id: botTaskTable.id })
    .get()
  return toTaskDTO(loadRow(inserted.id) as BotTaskRow)
}

/* 更新状态 / 起止时间 */
export function saveTaskState(
  id: number,
  patch: {
    status?: BotTaskStatus
    startedAt?: string
    endedAt?: string
  }
): void {
  getDb()
    .update(botTaskTable)
    .set({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.startedAt !== undefined ? { startedAt: patch.startedAt } : {}),
      ...(patch.endedAt !== undefined ? { endedAt: patch.endedAt } : {}),
      updateTime: new Date().toISOString()
    })
    .where(eq(botTaskTable.id, id))
    .run()
}

/* 保存步骤进度（可选同步计数） */
function saveProgress(
  id: number,
  progress: BotTaskStepProgress[],
  counters: { progressFailCount?: number; replanCount?: number } = {}
): void {
  getDb()
    .update(botTaskTable)
    .set({
      progressJson: JSON.stringify(progress),
      ...(counters.progressFailCount !== undefined
        ? { progressFailCount: counters.progressFailCount }
        : {}),
      ...(counters.replanCount !== undefined ? { replanCount: counters.replanCount } : {}),
      updateTime: new Date().toISOString()
    })
    .where(eq(botTaskTable.id, id))
    .run()
}

/* 首次规划 */
export function initPlan(id: number, steps: BotTaskPlanStep[]): void {
  const plan = normalizePlan(steps)
  const progress: BotTaskStepProgress[] = plan.map((step) => ({
    no: step.no,
    status: 'pending',
    progress: '',
    attempts: 0,
    sessionId: 0
  }))
  const now = new Date().toISOString()
  getDb()
    .update(botTaskTable)
    .set({
      planJson: JSON.stringify(plan),
      progressJson: JSON.stringify(progress),
      progressFailCount: 0,
      replanCount: 0,
      status: 'running',
      startedAt: now,
      endedAt: '',
      updateTime: now
    })
    .where(eq(botTaskTable.id, id))
    .run()
}

/* 重规划：保留已成功步骤，新步骤从当前之后追加；返回累计连续重规划次数 */
export function applyReplan(id: number, newSteps: BotTaskPlanStep[]): number {
  const row = loadRow(id)
  if (!row) {
    return 0
  }
  const plan = normalizePlan(parseJson(row.planJson, []))
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const kept: Array<{ plan: BotTaskPlanStep; state: BotTaskStepProgress }> = []
  for (const step of plan) {
    const state = progress.find((item) => item.no === step.no)
    if (state?.status === 'success') {
      kept.push({ plan: step, state })
    }
  }
  const mergedPlan = normalizePlan([...kept.map((item) => item.plan), ...newSteps])
  const mergedProgress: BotTaskStepProgress[] = mergedPlan.map((step, index) => {
    /* 前段按原序一一继承已成功步骤的进度与会话，后段重规划追加步骤一律从 pending 开始 */
    const previous = kept[index]?.state
    return previous
      ? { ...previous, no: step.no }
      : { no: step.no, status: 'pending', progress: '', attempts: 0, sessionId: 0 }
  })
  const replanCount = row.replanCount + 1
  getDb()
    .update(botTaskTable)
    .set({
      planJson: JSON.stringify(mergedPlan),
      progressJson: JSON.stringify(mergedProgress),
      progressFailCount: 0,
      replanCount,
      updateTime: new Date().toISOString()
    })
    .where(eq(botTaskTable.id, id))
    .run()
  return replanCount
}

/* 当前步骤（第一个非 success） */
export function currentStepOf(task: BotTaskDTO): {
  plan: BotTaskPlanStep
  state: BotTaskStepProgress
} | null {
  for (const plan of task.plan) {
    const state = task.progress.find((item) => item.no === plan.no)
    if (!state || state.status !== 'success') {
      return state ? { plan, state } : null
    }
  }
  return null
}

/* 开始一次委派：步骤 running、attempts+1、记录会话 */
export function startAttempt(id: number, stepNo: number, sessionId: number): void {
  const row = loadRow(id)
  if (!row) {
    return
  }
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const step = progress.find((item) => item.no === stepNo)
  if (!step) {
    return
  }
  step.status = 'running'
  step.attempts += 1
  step.sessionId = sessionId
  const now = new Date().toISOString()
  getDb()
    .update(botTaskTable)
    .set({
      progressJson: JSON.stringify(progress),
      progressFailCount: 0,
      status: 'running',
      startedAt: row.startedAt || now,
      updateTime: now
    })
    .where(eq(botTaskTable.id, id))
    .run()
}

/* 步骤通过；replanned 为重规划触发的通过，保留连续重规划计数 */
export function settlePass(id: number, stepNo: number, text: string, replanned = false): void {
  const row = loadRow(id)
  if (!row) {
    return
  }
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const step = progress.find((item) => item.no === stepNo)
  if (!step) {
    return
  }
  step.status = 'success'
  step.progress = text
  saveProgress(id, progress, {
    progressFailCount: 0,
    ...(replanned ? {} : { replanCount: 0 })
  })
}

/* 步骤失败待重试 */
export function settleRetry(id: number, stepNo: number, feedback: string): void {
  const row = loadRow(id)
  if (!row) {
    return
  }
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const step = progress.find((item) => item.no === stepNo)
  if (!step) {
    return
  }
  step.status = 'pending'
  step.progress = feedback
  saveProgress(id, progress, { progressFailCount: 0, replanCount: 0 })
}

/* 失败 / 取消 / 完成 */
export function failTask(id: number, stepNo: number | null, reason: string): void {
  const row = loadRow(id)
  if (!row) {
    return
  }
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  if (stepNo !== null) {
    const step = progress.find((item) => item.no === stepNo)
    if (step) {
      step.status = 'failed'
      step.progress = reason
    }
  }
  getDb()
    .update(botTaskTable)
    .set({
      progressJson: JSON.stringify(progress),
      status: 'failed',
      endedAt: new Date().toISOString(),
      updateTime: new Date().toISOString()
    })
    .where(eq(botTaskTable.id, id))
    .run()
}

/* 完成 */
export function completeTask(id: number): void {
  const now = new Date().toISOString()
  getDb()
    .update(botTaskTable)
    .set({ status: 'completed', endedAt: now, updateTime: now })
    .where(eq(botTaskTable.id, id))
    .run()
}

/* 连续处理失败累计；返回累计值 */
export function countProgressFail(id: number): number {
  const row = loadRow(id)
  if (!row) {
    return 0
  }
  const progressFailCount = row.progressFailCount + 1
  getDb()
    .update(botTaskTable)
    .set({ progressFailCount, updateTime: new Date().toISOString() })
    .where(eq(botTaskTable.id, id))
    .run()
  return progressFailCount
}

/* 删除任务：返回需要终止的子会话（仅运行中的当前步骤） */
export function deleteTask(id: number): number {
  const row = loadRow(id)
  if (!row) {
    return 0
  }
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const current = progress.find((item) => item.status !== 'success')
  const running = row.status === 'pending' || row.status === 'running'
  getDb().delete(botTaskTable).where(eq(botTaskTable.id, id)).run()
  return running ? current?.sessionId ?? 0 : 0
}

/* 任务命令：只由 Bot 对话触发；返回需要终止的会话 ID */
export function taskCommand(id: number, command: BotTaskCommand): number {
  const row = loadRow(id)
  if (!row) {
    throw new Error(t('bot.error.taskMissing'))
  }
  const progress = normalizeProgress(parseJson(row.progressJson, []))
  const current = progress.find((item) => item.status !== 'success')
  const now = new Date().toISOString()
  if (command === 'cancel') {
    const current = progress.find((item) => item.status !== 'success')
    if (current && current.status === 'running') {
      current.status = 'failed'
      saveProgress(id, progress)
    }
    saveTaskState(id, { status: 'cancelled', endedAt: now })
    return current?.sessionId ?? 0
  }
  /* retry：重置执行进度与连续计数，保留计划 */
  const reset: BotTaskStepProgress[] = normalizePlan(parseJson(row.planJson, [])).map((step) => ({
    no: step.no,
    status: 'pending',
    progress: '',
    attempts: 0,
    sessionId: 0
  }))
  getDb()
    .update(botTaskTable)
    .set({
      progressJson: JSON.stringify(reset),
      progressFailCount: 0,
      replanCount: 0,
      status: 'pending',
      startedAt: now,
      endedAt: '',
      updateTime: now
    })
    .where(eq(botTaskTable.id, id))
    .run()
  return 0
}
