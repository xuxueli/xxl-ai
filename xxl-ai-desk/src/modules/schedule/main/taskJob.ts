/*
 * 定时任务调度器：每个启用任务持有一个 croner 实例，按 taskId 维护在 Map 中。
 *   - 回调只做「取计划时刻 + 准入 + 派发」，长轮次由 runner 异步执行，不阻塞计时器；
 *   - 规则变化 / 启停 / 删除只重建对应任务，互不影响；
 *   - 计时器丢失、时钟漂移、系统唤醒后的重建由统一巡检调用本模块完成。
 * @author xuxueli 2026-11-22
 */

import log from 'electron-log/main'
import { Cron } from 'croner'
import type { CronOptions } from 'croner'
import { t } from '@modules/common/main/i18n'
import { toCronerExpression } from '@modules/schedule/shared'
import type { ScheduledTaskDTO } from '@modules/schedule/shared'
import { getScheduledTask, listScheduledTasks, markScheduledRun } from './scheduledTaskService'
import { startScheduledRun } from './runner'
import { skipRunLog } from './runLog'

/* 计划时刻允许的延迟：超过视为休眠 / 事件循环阻塞造成的错过，不补跑 */
const MISSED_GRACE = 60_000
/* 期望时刻与 croner 下次触发的允许误差：超过视为时钟调整或计时器丢失 */
const SLOT_TOLERANCE = 5_000

/* 单任务调度器：croner 实例 + 表达式签名 + 本次期望触发时刻 */
interface TaskJobEntry {
  /* croner 实例 */
  job: Cron
  /* 表达式与启停签名，用于判断是否需要重建 */
  signature: string
  /* 本次期望触发时刻（毫秒，0 表示无后续触发） */
  armedSlotAt: number
}

/* 任务维度调度器：taskId → 调度器实例 */
const taskJobs = new Map<number, TaskJobEntry>()

/* 任务签名：只有表达式或启停变化才需要重建计时器 */
function taskSignature(task: ScheduledTaskDTO): string {
  return `${task.triggerEnabled ? 1 : 0}|${task.triggerExpression}`
}

/* 计时器选项：日 / 周取交集；展开后的列表按固定时刻处理，保持与旧实现的时区解释一致 */
function cronOptions(): CronOptions {
  return {
    mode: '7-part',
    domAndDow: true,
    fixedTimeRule: 'no-wildcard',
    /* 串行与阻塞策略由 runner 准入统一裁决，避免 croner 静默丢触发 */
    protect: false,
    catch: (error) => log.error('[schedule] 调度器回调异常', error)
  }
}

/* 清除单个任务的调度器（不存在时忽略） */
export function removeTaskJob(taskId: number): void {
  const entry = taskJobs.get(taskId)
  if (!entry) {
    return
  }
  entry.job.stop()
  taskJobs.delete(taskId)
}

/* 清除全部调度器（退出 / 全量重建共用） */
export function clearTaskJobs(): void {
  for (const taskId of [...taskJobs.keys()]) {
    removeTaskJob(taskId)
  }
}

/*
 * 处理一次错过的计划触发：按任务策略忽略记账或立即执行一次（仅补最近一次）。
 *   - 立即执行策略仍受任务有效性约束：引用失效时由上报失败日志留痕；
 *   - 忽略策略命中失效任务时，用具体失效原因代替「已过期」提示，避免掩盖真实原因。
 */
function handleMissedRun(taskId: number, target: number): void {
  const slotAt = new Date(target).toISOString()
  const task = getScheduledTask(taskId)
  /* 任务已删除：跳过记账，避免产生孤立运行日志 */
  if (!task) {
    return
  }
  if (task.triggerExpiredPolicy === 'runOnce') {
    try {
      const result = startScheduledRun(taskId, 'expired', slotAt)
      log.warn(
        `[schedule] 计划时刻已错过，按策略立即补跑 task=${taskId} slot=${slotAt} session=${result.sessionId}`
      )
    } catch (error) {
      /* 补跑失败不能阻断后续重排，原因已由运行日志记录 */
      log.error(`[schedule] 错过触发补跑失败 task=${taskId}`, error)
    }
    return
  }
  /* 任务引用失效：失败日志记录具体原因，不再用「已过期」覆盖 */
  const failed = Boolean(task.handleInvalidReason)
  const reason = failed ? task.handleInvalidReason : t('runtime.error.scheduleExpiredIgnored')
  try {
    skipRunLog({
      taskId,
      triggerType: 'expired',
      slotAt,
      status: failed ? 'failed' : 'skipped',
      error: reason
    })
    /* 触发水位随计划时刻推进，避免下次装载重复判定同一时刻 */
    markScheduledRun(taskId, {
      triggerLastAt: slotAt,
      handleLastStatus: failed ? 'failed' : 'skipped',
      handleLastError: reason
    })
  } catch (error) {
    /* 记账失败不能阻断后续重排 */
    log.error(`[schedule] 错过触发记账失败 task=${taskId}`, error)
  }
  log.warn(`[schedule] 计划时刻已错过，重排下一轮 task=${taskId} slot=${slotAt}`)
}

/*
 * 装载 / 唤醒时判定错过：触发水位之后到现在的最近一次计划时刻。
 *   - 水位取 triggerLastAt；历史任务水位为空时回退创建时间，避免从未运行过的任务永远无法补记；
 *   - 水位只作为起点，早于水位的历史计划不回溯；
 *   - 只处理最近一次，不回溯全部历史。
 */
function detectMissedOnArm(task: ScheduledTaskDTO, job: Cron): void {
  const previous = job.previousRuns(1)[0]
  if (!previous) {
    return
  }
  const previousAt = previous.getTime()
  const last = Date.parse(task.triggerLastAt || task.addTime)
  if (!Number.isFinite(last) || last <= 0) {
    /* 无可用水位：本次只作为基线，不补记 */
    return
  }
  if (previousAt > last) {
    handleMissedRun(task.id, previousAt)
  }
}

/* 创建任务调度器：规则无法转换或无未来触发时返回 null */
function createTaskJob(task: ScheduledTaskDTO): TaskJobEntry | null {
  const pattern = toCronerExpression(task.triggerExpression)
  if (!pattern) {
    log.error(`[schedule] 触发规则无法转换为调度表达式 task=${task.id}`)
    return null
  }
  try {
    const job = new Cron(pattern, cronOptions(), () => onTaskTick(task.id))
    const next = job.nextRun()
    if (!next) {
      job.stop()
      return null
    }
    detectMissedOnArm(task, job)
    return { job, signature: taskSignature(task), armedSlotAt: next.getTime() }
  } catch (error) {
    /* 单个任务创建失败只影响自身，巡检会按签名继续兜底 */
    log.error(`[schedule] 调度器创建失败 task=${task.id}`, error)
    return null
  }
}

/*
 * croner 触发回调：同步完成时刻推进与派发，立即返回。
 *   - slotAt 取期望触发时刻，保证 (task_id, slot_at) 幂等键稳定；
 *   - 迟到超过阈值按任务「调度过期策略」处理；
 *   - 执行异常由 executeRun 自己收尾，不冒泡到 croner。
 */
function onTaskTick(taskId: number): void {
  const entry = taskJobs.get(taskId)
  if (!entry) {
    return
  }
  const slotAt = entry.armedSlotAt
  const next = entry.job.nextRun()
  entry.armedSlotAt = next ? next.getTime() : 0
  if (!slotAt) {
    return
  }
  if (Date.now() - slotAt > MISSED_GRACE) {
    handleMissedRun(taskId, slotAt)
    return
  }
  try {
    startScheduledRun(taskId, 'schedule', new Date(slotAt).toISOString())
  } catch (error) {
    /* 单次触发失败不终止调度：下一周期继续，错误写入运行结果或日志 */
    log.error(`[schedule] 任务触发失败 task=${taskId}`, error)
  }
}

/* 按任务快照同步调度器：签名未变则保留，表达式 / 启停变化时重建 */
export function syncTaskJob(task: ScheduledTaskDTO, force = false): void {
  const existing = taskJobs.get(task.id)
  const signature = taskSignature(task)
  if (
    !force &&
    task.triggerEnabled &&
    task.triggerNextAt &&
    existing &&
    existing.signature === signature &&
    !existing.job.isStopped()
  ) {
    return
  }
  removeTaskJob(task.id)
  if (!task.triggerEnabled || !task.triggerNextAt) {
    return
  }
  const entry = createTaskJob(task)
  if (entry) {
    taskJobs.set(task.id, entry)
  }
}

/* 全量重建：启动 / 唤醒 / 配置整体变化时使用 */
export function resyncTaskJobs(): void {
  clearTaskJobs()
  for (const task of listScheduledTasks()) {
    try {
      syncTaskJob(task)
    } catch (error) {
      /* 单个任务失败不影响其它任务，由巡检继续兜底 */
      log.error(`[schedule] 任务调度器装载失败 task=${task.id}`, error)
    }
  }
}

/* 巡检对账：缺失 / 已停止 / 时钟漂移 / 计时器丢失时重建，已删除任务清理 */
export function reconcileTaskJob(task: ScheduledTaskDTO, now: number): void {
  if (!task.triggerEnabled || !task.triggerNextAt) {
    removeTaskJob(task.id)
    return
  }
  const entry = taskJobs.get(task.id)
  if (!entry || entry.job.isStopped()) {
    syncTaskJob(task)
    return
  }
  const next = entry.job.nextRun()
  const nextAt = next ? next.getTime() : 0
  if (nextAt === 0 || entry.armedSlotAt === 0) {
    /* 无后续触发 / 期望时刻丢失：按最新规则重建 */
    syncTaskJob(task, true)
    return
  }
  /* 期望时刻仍在未来：只校正明显的时钟漂移 */
  if (entry.armedSlotAt > now) {
    if (Math.abs(nextAt - entry.armedSlotAt) > SLOT_TOLERANCE) {
      syncTaskJob(task, true)
    }
    return
  }
  /* 期望时刻已过仍未触发：判定计时器丢失，重建时按持久化水位与过期策略处理 */
  if (now - entry.armedSlotAt > MISSED_GRACE) {
    syncTaskJob(task, true)
  }
}

/* 清理已删除任务的调度器 */
export function pruneTaskJobs(aliveTaskIds: Set<number>): void {
  for (const taskId of [...taskJobs.keys()]) {
    if (!aliveTaskIds.has(taskId)) {
      removeTaskJob(taskId)
    }
  }
}

/* 系统休眠：暂停全部计时器，避免休眠期间状态漂移 */
export function pauseTaskJobs(): void {
  for (const entry of taskJobs.values()) {
    entry.job.pause()
  }
}
