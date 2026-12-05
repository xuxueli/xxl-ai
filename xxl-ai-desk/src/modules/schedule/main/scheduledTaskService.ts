/*
 * 定时任务服务：任务配置 CRUD、字段校验与 DTO 归一。
 *   - 调度器只消费本服务的查询结果，不直接读写任务表；
 *   - 运行结果由任务表持久化，运行中状态由 runState 进程内维护。
 * @author xuxueli 2026-11-15
 */

import { eq } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { getAgentById } from '@modules/plugin/agent/main'
import { getProject } from '@modules/plugin/project/main'
import { getProvider } from '@modules/settings/provider/main'
import { getSettings } from '@modules/settings/settings/main'
import { DEFAULT_RESOURCE_PERMISSION, normalizeResourcePermission } from '@modules/common/shared/resourcePermission'
import {
  DEFAULT_REASONING_LEVEL,
  isSessionModel,
  normalizeReasoningLevel
} from '@modules/common/shared/model'
import {
  SCHEDULE_DEFAULT_EXPRESSION,
  nextRunTimes,
  normalizeScheduleExpression,
  validateScheduleFields
} from '@modules/schedule/shared'
import type {
  ScheduleConfigDTO,
  ScheduleExpiredPolicy,
  ScheduleRunStatus,
  ScheduleSessionBlockPolicy,
  ScheduleSessionMode,
  ScheduledTaskDTO,
  ScheduledTaskInput
} from '@modules/schedule/shared'
import { scheduledTaskTable } from './schema'
import { clearRunLogs } from './runLog'
import { isTaskRunning } from './runState'

type ScheduledTaskRow = typeof scheduledTaskTable.$inferSelect

/* 会话设置方式归一：非法值回退「复用上次会话」 */
function normalizeSessionMode(value: unknown): ScheduleSessionMode {
  return value === 'new' ? 'new' : 'reuse'
}

/* 会话阻塞策略归一：非法值回退「本次调度忽略」 */
function normalizeSessionBlockPolicy(value: unknown): ScheduleSessionBlockPolicy {
  return value === 'force' ? 'force' : 'skip'
}

/* 调度过期策略归一：非法值回退「忽略」 */
function normalizeExpiredPolicy(value: unknown): ScheduleExpiredPolicy {
  return value === 'runOnce' ? 'runOnce' : 'ignore'
}

/* 任务超时归一：0 表示不限时，其余取整到 >=1 分钟 */
function normalizeTimeoutMinutes(value: unknown): number {
  const minutes = Math.floor(Number(value))
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 0
}

/* 运行结果归一：只保留已知结果，其余视为未运行 */
function normalizeRunStatus(value: unknown): ScheduleRunStatus {
  return value === 'success' || value === 'failed' || value === 'skipped' ? value : 'idle'
}

/* 下次触发时间：规则无未来时间（如年份已过）时返回 null */
function nextRunAtOf(expression: string): string | null {
  return nextRunTimes(expression, 1)[0] ?? null
}

/* 读取任务行（不存在返回 undefined），供查询与写入前的存在性校验共用 */
function findRow(id: number): ScheduledTaskRow | undefined {
  if (!id) {
    return undefined
  }
  return getDb().select().from(scheduledTaskTable).where(eq(scheduledTaskTable.id, id)).get()
}

/* 供应商 / 模型失效提示：保存与运行共用同一判断，禁止静默回退 */
function targetInvalidReason(providerId: number, modelId: string): string {
  const provider = providerId ? getProvider(providerId) : null
  if (!provider || !provider.enabled) {
    return t('runtime.error.scheduleProviderMissing')
  }
  const model = provider.models.find((item) => item.id === modelId)
  if (!model || !isSessionModel(model)) {
    return t('runtime.error.scheduleModelMissing')
  }
  return ''
}

/* 项目 / Agent / 供应商 / 模型失效提示：列表与运行前共用同一判断，避免两处口径不一致 */
function invalidReasonOf(row: ScheduledTaskRow): string {
  if (!row.handleProjectId || !getProject(row.handleProjectId)) {
    return t('runtime.error.scheduleProjectMissing')
  }
  if (!row.handleAgentId || !getAgentById(row.handleAgentId)) {
    return t('runtime.error.scheduleAgentMissing')
  }
  return targetInvalidReason(row.handleProviderId, row.handleModelId)
}

/* 行记录 → DTO（运行时派生字段在这里统一回填） */
function toDTO(row: ScheduledTaskRow): ScheduledTaskDTO {
  const triggerEnabled = row.triggerEnabled === 1
  /* 读取边界归一：存量脏数据回退默认规则，避免 UI 解析失败 */
  const triggerExpression =
    normalizeScheduleExpression(row.triggerExpression) || SCHEDULE_DEFAULT_EXPRESSION
  return {
    id: row.id,
    name: row.name,
    handlePrompt: row.handlePrompt,
    handleProjectId: row.handleProjectId,
    handleAgentId: row.handleAgentId,
    handleProviderId: row.handleProviderId,
    handleModelId: row.handleModelId,
    handleReasoningLevel: normalizeReasoningLevel(row.handleReasoningLevel),
    handleResourcePermission: normalizeResourcePermission(row.handleResourcePermission),
    triggerExpression,
    handleSessionMode: normalizeSessionMode(row.handleSessionMode),
    handleSessionBlockPolicy: normalizeSessionBlockPolicy(row.handleSessionBlockPolicy),
    triggerExpiredPolicy: normalizeExpiredPolicy(row.triggerExpiredPolicy),
    handleTimeoutMinutes: normalizeTimeoutMinutes(row.handleTimeoutMinutes),
    triggerEnabled,
    triggerLastAt: row.triggerLastAt,
    handleLastStatus: normalizeRunStatus(row.handleLastStatus),
    handleLastError: row.handleLastError,
    handleLastSessionId: row.handleLastSessionId,
    addTime: row.addTime,
    updateTime: row.updateTime,
    triggerNextAt: triggerEnabled ? nextRunAtOf(triggerExpression) : null,
    handleRunning: isTaskRunning(row.id),
    handleInvalidReason: invalidReasonOf(row)
  }
}

/*
 * 任务名称自然排序：中文按拼音、数字按数值比较（如「任务2」排在「任务10」之前）。
 * 同名时按主键升序，保证顺序稳定。
 */
const taskNameCollator = new Intl.Collator('zh-Hans', { numeric: true, sensitivity: 'base' })

/* 全部定时任务（任务名称自然排序） */
export function listScheduledTasks(): ScheduledTaskDTO[] {
  return getDb()
    .select()
    .from(scheduledTaskTable)
    .all()
    .map(toDTO)
    .sort((a, b) => taskNameCollator.compare(a.name, b.name) || a.id - b.id)
}

/* 单个定时任务 */
export function getScheduledTask(id: number): ScheduledTaskDTO | null {
  const row = findRow(id)
  return row ? toDTO(row) : null
}

/* 保存定时任务：校验、归一、upsert；不负责调度重排（由 IPC 编排） */
export function saveScheduledTask(input: ScheduledTaskInput): ScheduledTaskDTO {
  /* 字段规则与渲染层共用同一实现：一处调整，两端口径一致 */
  const fieldError = validateScheduleFields(input)
  if (fieldError) {
    throw new Error(t(`runtime.error.${fieldError}`))
  }
  const name = input.name.trim()
  const handlePrompt = input.handlePrompt.trim()
  const triggerExpression = normalizeScheduleExpression(input.triggerExpression)
  if (!input.handleProjectId || !getProject(input.handleProjectId)) {
    throw new Error(t('runtime.error.scheduleProjectMissing'))
  }
  if (!input.handleAgentId || !getAgentById(input.handleAgentId)) {
    throw new Error(t('runtime.error.scheduleAgentMissing'))
  }
  const targetError = targetInvalidReason(input.handleProviderId, input.handleModelId)
  if (targetError) {
    throw new Error(targetError)
  }

  const db = getDb()
  const now = new Date().toISOString()
  const existing = input.id ? findRow(input.id) : undefined
  if (input.id && !existing) {
    throw new Error(t('runtime.error.scheduleTaskMissing'))
  }
  const handleSessionMode = normalizeSessionMode(input.handleSessionMode)
  /*
   * 规则或启停变化后旧的触发水位失效，重置为当前时刻作为新基线：
   * 保留空串会让「从未运行过」的任务永远无法判定错过，导致关机 / 休眠错过既不执行也不记账。
   */
  const slotReset =
    !existing ||
    existing.triggerExpression !== triggerExpression ||
    (existing.triggerEnabled === 1) !== (input.triggerEnabled ?? true)

  const record = {
    name,
    handlePrompt,
    handleProjectId: input.handleProjectId,
    handleAgentId: input.handleAgentId,
    handleProviderId: input.handleProviderId ?? 0,
    handleModelId: input.handleModelId ?? '',
    handleReasoningLevel: normalizeReasoningLevel(
      input.handleReasoningLevel ?? DEFAULT_REASONING_LEVEL
    ),
    handleResourcePermission: normalizeResourcePermission(
      input.handleResourcePermission ?? DEFAULT_RESOURCE_PERMISSION
    ),
    triggerExpression,
    handleSessionMode,
    /* 阻塞策略只对「复用上次会话」生效：新建模式统一存默认值，避免切换后残留旧策略 */
    handleSessionBlockPolicy:
      handleSessionMode === 'new'
        ? 'skip'
        : normalizeSessionBlockPolicy(input.handleSessionBlockPolicy),
    triggerExpiredPolicy: normalizeExpiredPolicy(input.triggerExpiredPolicy),
    handleTimeoutMinutes: normalizeTimeoutMinutes(input.handleTimeoutMinutes),
    triggerEnabled: (input.triggerEnabled ?? true) ? 1 : 0,
    triggerLastAt: slotReset ? now : (existing?.triggerLastAt ?? ''),
    handleLastStatus: existing?.handleLastStatus ?? 'idle',
    handleLastError: existing?.handleLastError ?? '',
    handleLastSessionId: existing?.handleLastSessionId ?? 0,
    addTime: existing?.addTime ?? now,
    updateTime: now
  }
  /*
   * 会话属性变化后旧会话不再代表当前配置：
   * 清空复用指针，避免「复用上次会话」继续用旧的模型 / 项目 / 权限运行。
   */
  if (
    existing &&
    (existing.handleProjectId !== record.handleProjectId ||
      existing.handleAgentId !== record.handleAgentId ||
      existing.handleProviderId !== record.handleProviderId ||
      existing.handleModelId !== record.handleModelId ||
      existing.handleReasoningLevel !== record.handleReasoningLevel ||
      existing.handleResourcePermission !== record.handleResourcePermission)
  ) {
    record.handleLastSessionId = 0
  }

  if (existing) {
    db.update(scheduledTaskTable)
      .set(record)
      .where(eq(scheduledTaskTable.id, existing.id))
      .run()
    return toDTO({ id: existing.id, ...record })
  }

  const inserted = db
    .insert(scheduledTaskTable)
    .values(record)
    .returning({ id: scheduledTaskTable.id })
    .get()
  return toDTO({ id: inserted.id, ...record })
}

/* 启停：仅影响后续调度，不终止正在运行的实例；启停切换同时刷新触发水位 */
export function setScheduledTaskEnabled(id: number, enabled: boolean): void {
  const db = getDb()
  const existing = findRow(id)
  if (!existing) {
    throw new Error(t('runtime.error.scheduleTaskMissing'))
  }
  const now = new Date().toISOString()
  db.update(scheduledTaskTable)
    .set({
      triggerEnabled: enabled ? 1 : 0,
      /* 停用期间的计划时刻不算错过：以切换时刻作为新基线 */
      triggerLastAt: now,
      updateTime: now
    })
    .where(eq(scheduledTaskTable.id, id))
    .run()
}

/* 删除任务配置：运行日志一并清理，历史会话由会话域保留 */
export function deleteScheduledTask(id: number): void {
  if (!id) {
    return
  }
  getDb().delete(scheduledTaskTable).where(eq(scheduledTaskTable.id, id)).run()
  clearRunLogs({ taskId: id })
}

/* 写入最近一次触发结果与触发水位 */
export function markScheduledRun(
  id: number,
  patch: {
    triggerLastAt?: string
    handleLastStatus?: ScheduleRunStatus
    handleLastError?: string
    handleLastSessionId?: number
  }
): void {
  const existing = findRow(id)
  if (!existing) {
    return
  }
  getDb().update(scheduledTaskTable)
    .set({
      triggerLastAt: patch.triggerLastAt ?? existing.triggerLastAt,
      handleLastStatus: patch.handleLastStatus ?? existing.handleLastStatus,
      handleLastError: patch.handleLastError ?? existing.handleLastError,
      handleLastSessionId: patch.handleLastSessionId ?? existing.handleLastSessionId
    })
    .where(eq(scheduledTaskTable.id, id))
    .run()
}

/* 定时调度设置：休眠开关、最大并发数与巡检间隔 */
export function getScheduleConfig(): ScheduleConfigDTO {
  const settings = getSettings()
  return {
    keepAwake: settings.scheduleKeepAwake,
    maxConcurrency: settings.scheduleMaxConcurrency,
    watchdogInterval: settings.scheduleWatchdogInterval
  }
}
