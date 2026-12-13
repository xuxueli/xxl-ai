/*
 * 知识库服务：增删改查、文档数统计与级联清理。
 * @author xuxueli 2026-12-13
 */

import { rm } from 'fs/promises'
import { count, eq } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import {
  CHUNK_OVERLAP_MAX,
  CHUNK_OVERLAP_MIN,
  CHUNK_SIZE_MAX,
  CHUNK_SIZE_MIN,
  DEFAULT_CHUNK_OVERLAP,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_TOP_K,
  KNOWLEDGE_DESCRIPTION_MAX_CHARS,
  KNOWLEDGE_NAME_MAX_CHARS,
  TOP_K_MAX,
  TOP_K_MIN,
  type KnowledgeBaseDTO,
  type KnowledgeBaseSaveInput
} from '../shared'
import { knowledgeBaseTable, knowledgeChunkTable, knowledgeDocTable } from './schema'
import { baseDir } from './knowledgePath'
import { resolveEmbeddingConfig } from './embedding'

type BaseRow = typeof knowledgeBaseTable.$inferSelect

/* 读取知识库行 */
export function getKnowledgeBaseRow(id: number): BaseRow | null {
  const row = getDb().select().from(knowledgeBaseTable).where(eq(knowledgeBaseTable.id, id)).get()
  return row ?? null
}

/* 行 → DTO */
export function toBaseDTO(row: BaseRow, docCount: number): KnowledgeBaseDTO {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    embedProviderId: row.embedProviderId,
    embedModelId: row.embedModelId,
    chunkSize: row.chunkSize,
    chunkOverlap: row.chunkOverlap,
    topK: row.topK,
    docCount,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 各知识库文档数 */
function docCountMap(): Map<number, number> {
  const rows = getDb()
    .select({ baseId: knowledgeDocTable.baseId, total: count() })
    .from(knowledgeDocTable)
    .groupBy(knowledgeDocTable.baseId)
    .all()
  return new Map(rows.map((row) => [row.baseId, Number(row.total)]))
}

/* 知识库列表：含文档数 */
export function listKnowledgeBases(): KnowledgeBaseDTO[] {
  const counts = docCountMap()
  return getDb()
    .select()
    .from(knowledgeBaseTable)
    .orderBy(knowledgeBaseTable.id)
    .all()
    .map((row) => toBaseDTO(row, counts.get(row.id) ?? 0))
}

/* 全部知识库 id（Agent 保存校验用） */
export function listKnowledgeBaseIds(): number[] {
  return getDb()
    .select({ id: knowledgeBaseTable.id })
    .from(knowledgeBaseTable)
    .all()
    .map((row) => row.id)
}

/* 归一名称 / 描述 */
function normalizeName(value: string | undefined): string {
  const name = (value ?? '').trim()
  if (!name) {
    throw new Error(t('knowledge.error.nameRequired'))
  }
  if (name.length > KNOWLEDGE_NAME_MAX_CHARS) {
    throw new Error(t('knowledge.error.nameTooLong', [KNOWLEDGE_NAME_MAX_CHARS]))
  }
  return name
}

function normalizeDescription(value: string | undefined): string {
  return (value ?? '').trim().slice(0, KNOWLEDGE_DESCRIPTION_MAX_CHARS)
}

/* 归一整数并校验范围 */
function integerInRange(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
  key: string
): number {
  const parsed = Number(value ?? fallback)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(t('knowledge.error.paramRange', [t(key), String(min), String(max)]))
  }
  return Math.round(parsed)
}

/* 归一保存入参 */
function normalizeInput(input: KnowledgeBaseSaveInput, existing: BaseRow | null) {
  const name = normalizeName(input.name ?? existing?.name)
  const description = normalizeDescription(input.description ?? existing?.description)
  const embedProviderId = Number(input.embedProviderId ?? existing?.embedProviderId ?? 0)
  const embedModelId = (input.embedModelId ?? existing?.embedModelId ?? '').trim()
  /* 嵌入模型必须存在、启用且类型为 embedding */
  resolveEmbeddingConfig(embedProviderId, embedModelId)
  const chunkSize = integerInRange(
    input.chunkSize ?? existing?.chunkSize,
    DEFAULT_CHUNK_SIZE,
    CHUNK_SIZE_MIN,
    CHUNK_SIZE_MAX,
    'knowledge.chunkSize'
  )
  const chunkOverlap = integerInRange(
    input.chunkOverlap ?? existing?.chunkOverlap,
    DEFAULT_CHUNK_OVERLAP,
    CHUNK_OVERLAP_MIN,
    CHUNK_OVERLAP_MAX,
    'knowledge.chunkOverlap'
  )
  if (chunkOverlap >= chunkSize) {
    throw new Error(t('knowledge.error.overlapTooLarge'))
  }
  const topK = integerInRange(
    input.topK ?? existing?.topK,
    DEFAULT_TOP_K,
    TOP_K_MIN,
    TOP_K_MAX,
    'knowledge.topK'
  )
  return { name, description, embedProviderId, embedModelId, chunkSize, chunkOverlap, topK }
}

/* 保存知识库：向量化配置变化时清空旧向量并重置文档状态 */
export function saveKnowledgeBase(input: KnowledgeBaseSaveInput): KnowledgeBaseDTO {
  const db = getDb()
  const now = new Date().toISOString()
  const existing = input.id ? getKnowledgeBaseRow(input.id) : null
  if (input.id && !existing) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  const value = normalizeInput(input, existing)
  if (!existing) {
    const inserted = db
      .insert(knowledgeBaseTable)
      .values({ ...value, addTime: now, updateTime: now })
      .run()
    return toBaseDTO(getKnowledgeBaseRow(Number(inserted.lastInsertRowid))!, 0)
  }
  /* 嵌入模型或分片参数变化都会让旧分块失效，统一重置为未处理 */
  const vectorConfigChanged =
    existing.embedProviderId !== value.embedProviderId ||
    existing.embedModelId !== value.embedModelId ||
    existing.chunkSize !== value.chunkSize ||
    existing.chunkOverlap !== value.chunkOverlap
  db.transaction((tx) => {
    tx.update(knowledgeBaseTable)
      .set({ ...value, updateTime: now })
      .where(eq(knowledgeBaseTable.id, existing.id))
      .run()
    if (vectorConfigChanged) {
      tx.delete(knowledgeChunkTable).where(eq(knowledgeChunkTable.baseId, existing.id)).run()
      tx.update(knowledgeDocTable)
        .set({ chunkCount: 0, status: 0, updateTime: now })
        .where(eq(knowledgeDocTable.baseId, existing.id))
        .run()
    }
  })
  return toBaseDTO(getKnowledgeBaseRow(existing.id)!, docCountMap().get(existing.id) ?? 0)
}

/* 删除知识库：分块 → 文档 → 库目录 → 库记录 */
export async function removeKnowledgeBase(id: number): Promise<void> {
  const existing = getKnowledgeBaseRow(id)
  if (!existing) {
    return
  }
  getDb().transaction((tx) => {
    tx.delete(knowledgeChunkTable).where(eq(knowledgeChunkTable.baseId, id)).run()
    tx.delete(knowledgeDocTable).where(eq(knowledgeDocTable.baseId, id)).run()
    tx.delete(knowledgeBaseTable).where(eq(knowledgeBaseTable.id, id)).run()
  })
  await rm(baseDir(id), { recursive: true, force: true })
}
