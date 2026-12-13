/*
 * Bot 定义服务：单行懒创建、项目绑定校验、记忆游标与阈值维护。
 * @author xuxueli 2026-12-13
 */

import { eq } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { normalizeReasoningLevel } from '@modules/common/shared/model'
import { normalizeResourcePermission } from '@modules/common/shared/resourcePermission'
import { getAgentById } from '@modules/plugin/agent/main'
import { getProject } from '@modules/plugin/project/main'
import { getProvider } from '@modules/settings/provider/main'
import {
  BOT_INSTRUCTION_MAX_CHARS,
  BOT_MEMORY_DEFAULT,
  BOT_MEMORY_INTERVAL_MAX,
  BOT_MEMORY_INTERVAL_MIN,
  BOT_MEMORY_MAX_CHARS,
  BOT_MEMORY_THRESHOLD_MAX,
  BOT_MEMORY_THRESHOLD_MIN,
  BOT_INSPECTION_DEFAULT_SECONDS,
  BOT_INSPECTION_MAX_SECONDS,
  BOT_INSPECTION_MIN_SECONDS,
  type BotDTO,
  type BotMemoryConfig,
  type BotProjectBinding,
  type BotSaveInput
} from '../shared/contracts'
import { botTable } from './schema'
import { validateBindingModel } from './modelTarget'

type BotRow = typeof botTable.$inferSelect

/* 解析 JSON：非法值回退默认 */
function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw || '') as T
  } catch {
    return fallback
  }
}

/* 归一记忆阈值 */
function normalizeMemoryConfig(raw: unknown): BotMemoryConfig {
  const source = (raw ?? {}) as Partial<BotMemoryConfig>
  const minIntervalMinutes = Number(source.minIntervalMinutes)
  const messageThreshold = Number(source.messageThreshold)
  return {
    minIntervalMinutes:
      Number.isFinite(minIntervalMinutes) &&
      minIntervalMinutes >= BOT_MEMORY_INTERVAL_MIN &&
      minIntervalMinutes <= BOT_MEMORY_INTERVAL_MAX
        ? Math.trunc(minIntervalMinutes)
        : BOT_MEMORY_DEFAULT.minIntervalMinutes,
    messageThreshold:
      Number.isFinite(messageThreshold) &&
      messageThreshold >= BOT_MEMORY_THRESHOLD_MIN &&
      messageThreshold <= BOT_MEMORY_THRESHOLD_MAX
        ? Math.trunc(messageThreshold)
        : BOT_MEMORY_DEFAULT.messageThreshold
  }
}

/* 归一项目绑定 */
function normalizeBindings(raw: unknown): BotProjectBinding[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const seen = new Set<number>()
  const list: BotProjectBinding[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const source = item as Partial<BotProjectBinding>
    const projectId = Number(source.projectId) || 0
    if (!projectId || seen.has(projectId)) {
      continue
    }
    seen.add(projectId)
    list.push({
      projectId,
      agentId: Number(source.agentId) || 0,
      providerId: Number(source.providerId) || 0,
      modelId: String(source.modelId ?? ''),
      reasoningLevel: normalizeReasoningLevel(source.reasoningLevel ?? 'default'),
      resourcePermission: normalizeResourcePermission(source.resourcePermission ?? 'workspace-write')
    })
  }
  return list
}

/* 行 → DTO */
function toBotDTO(row: BotRow): BotDTO {
  return {
    id: row.id,
    name: row.name,
    instruction: row.instruction,
    memory: row.memory,
    memoryLastMessageId: row.memoryLastMessageId,
    memoryConfig: normalizeMemoryConfig(parseJson(row.memoryConfigJson, {})),
    inspectionIntervalSeconds: row.inspectionIntervalSeconds,
    providerId: row.providerId,
    modelId: row.modelId,
    reasoningLevel: normalizeReasoningLevel(row.reasoningLevel),
    projectBindings: normalizeBindings(parseJson(row.projectBindingsJson, [])),
    enabled: row.enabled === 1,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 懒创建单行 Bot（id=1） */
function ensureRow(): BotRow {
  const db = getDb()
  const existing = db.select().from(botTable).where(eq(botTable.id, 1)).get()
  if (existing) {
    return existing
  }
  const now = new Date().toISOString()
  db.insert(botTable)
    .values({
      id: 1,
      name: t('bot.defaultName'),
      instruction: '',
      memory: '',
      memoryLastMessageId: 0,
      memoryConfigJson: JSON.stringify(BOT_MEMORY_DEFAULT),
      inspectionIntervalSeconds: BOT_INSPECTION_DEFAULT_SECONDS,
      providerId: 0,
      modelId: '',
      reasoningLevel: 'default',
      projectBindingsJson: '[]',
      enabled: 1,
      addTime: now,
      updateTime: now
    })
    .run()
  return db.select().from(botTable).where(eq(botTable.id, 1)).get() as BotRow
}

/* 读取 Bot 定义 */
export function getBot(): BotDTO {
  return toBotDTO(ensureRow())
}

/* 按项目读取绑定 */
export function getBinding(bot: BotDTO, projectId: number): BotProjectBinding | null {
  return bot.projectBindings.find((item) => item.projectId === projectId) ?? null
}

/* 保存 Bot 定义 */
export function saveBot(input: BotSaveInput): BotDTO {
  const current = getBot()
  const instruction = input.instruction ?? current.instruction
  const memory = input.memory ?? current.memory
  if (instruction.length > BOT_INSTRUCTION_MAX_CHARS) {
    throw new Error(t('bot.error.instructionTooLong', [BOT_INSTRUCTION_MAX_CHARS]))
  }
  if (memory.length > BOT_MEMORY_MAX_CHARS) {
    throw new Error(t('bot.error.memoryTooLong', [BOT_MEMORY_MAX_CHARS]))
  }

  const memoryConfig = normalizeMemoryConfig({
    ...current.memoryConfig,
    ...(input.memoryConfig ?? {})
  })
  if (input.memoryConfig?.minIntervalMinutes !== undefined) {
    const value = Number(input.memoryConfig.minIntervalMinutes)
    if (
      !Number.isInteger(value) ||
      value < BOT_MEMORY_INTERVAL_MIN ||
      value > BOT_MEMORY_INTERVAL_MAX
    ) {
      throw new Error(
        t('bot.error.memoryIntervalRange', [BOT_MEMORY_INTERVAL_MIN, BOT_MEMORY_INTERVAL_MAX])
      )
    }
  }
  if (input.memoryConfig?.messageThreshold !== undefined) {
    const value = Number(input.memoryConfig.messageThreshold)
    if (
      !Number.isInteger(value) ||
      value < BOT_MEMORY_THRESHOLD_MIN ||
      value > BOT_MEMORY_THRESHOLD_MAX
    ) {
      throw new Error(
        t('bot.error.memoryThresholdRange', [BOT_MEMORY_THRESHOLD_MIN, BOT_MEMORY_THRESHOLD_MAX])
      )
    }
  }

  const providerId = input.providerId ?? current.providerId
  const modelId = input.modelId ?? current.modelId
  const enabled = input.enabled ?? current.enabled
  if (enabled && !providerId) {
    throw new Error(t('bot.error.providerMissing'))
  }
  if (enabled && !modelId) {
    throw new Error(t('bot.error.modelMissing'))
  }
  const inspectionIntervalSeconds = input.inspectionIntervalSeconds ?? current.inspectionIntervalSeconds
  if (
    !Number.isInteger(inspectionIntervalSeconds) ||
    inspectionIntervalSeconds < BOT_INSPECTION_MIN_SECONDS ||
    inspectionIntervalSeconds > BOT_INSPECTION_MAX_SECONDS
  ) {
    throw new Error(
      t('bot.error.inspectionIntervalRange', [BOT_INSPECTION_MIN_SECONDS, BOT_INSPECTION_MAX_SECONDS])
    )
  }
  if (providerId) {
    const provider = getProvider(providerId)
    if (!provider) {
      throw new Error(t('bot.error.providerMissing'))
    }
    if (!provider.enabled) {
      throw new Error(t('bot.error.providerDisabled', [provider.name]))
    }
    if (modelId && !provider.models.some((item) => item.id === modelId)) {
      throw new Error(t('bot.error.modelMissing'))
    }
  }

  const bindings = normalizeBindings(input.projectBindings ?? current.projectBindings)
  if (enabled && bindings.length === 0) {
    throw new Error(t('bot.error.projectRequired'))
  }
  for (const binding of bindings) {
    if (!getProject(binding.projectId)) {
      throw new Error(t('bot.error.projectMissing'))
    }
    if (!getAgentById(binding.agentId)) {
      throw new Error(t('bot.error.agentMissing'))
    }
    validateBindingModel(binding, providerId)
  }

  const now = new Date().toISOString()
  getDb()
    .update(botTable)
    .set({
      name: (input.name ?? current.name).trim() || t('bot.defaultName'),
      instruction,
      memory,
      memoryConfigJson: JSON.stringify(memoryConfig),
      inspectionIntervalSeconds,
      providerId,
      modelId,
      reasoningLevel: normalizeReasoningLevel(input.reasoningLevel ?? current.reasoningLevel),
      projectBindingsJson: JSON.stringify(bindings),
      enabled: enabled ? 1 : 0,
      updateTime: now
    })
    .where(eq(botTable.id, 1))
    .run()
  return toBotDTO(ensureRow())
}

/* 更新记忆与游标 */
export function saveMemory(memory: string, lastMessageId: number): void {
  getDb()
    .update(botTable)
    .set({
      memory: memory.slice(0, BOT_MEMORY_MAX_CHARS),
      memoryLastMessageId: lastMessageId,
      updateTime: new Date().toISOString()
    })
    .where(eq(botTable.id, 1))
    .run()
}
