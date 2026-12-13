/*
 * 知识库检索：查询向量 + 分块余弦相似度，按库 TopK 取命中。
 * @author xuxueli 2026-12-13
 */

import { and, eq, inArray } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { KNOWLEDGE_CONTEXT_MAX_CHARS, type KnowledgeHit, type KnowledgeRetrieval } from '../shared'
import { knowledgeBaseTable, knowledgeChunkTable, knowledgeDocTable } from './schema'
import { cosineSimilarity, decodeVector, embedTexts, resolveEmbeddingConfig } from './embedding'
import { getKnowledgeBaseRow } from './knowledgeBaseService'

/* 检索：单库失败降级，不影响其它知识库 */
export async function retrieveKnowledge(
  baseIds: number[],
  query: string,
  options?: { maxChars?: number }
): Promise<KnowledgeRetrieval> {
  const text = (query ?? '').trim()
  const ids = [...new Set(baseIds.filter((id) => Number.isInteger(id) && id > 0))]
  if (!text || ids.length === 0) {
    return { hits: [], degraded: [] }
  }
  const bases = getDb()
    .select()
    .from(knowledgeBaseTable)
    .where(inArray(knowledgeBaseTable.id, ids))
    .all()
  if (bases.length === 0) {
    return { hits: [], degraded: [] }
  }
  const db = getDb()
  /* 同一嵌入模型只请求一次查询向量 */
  const vectorCache = new Map<string, Float32Array>()
  const hits: KnowledgeRetrieval['hits'] = []
  const degraded: KnowledgeRetrieval['degraded'] = []

  for (const base of bases) {
    const hasChunks = db
      .select({ id: knowledgeChunkTable.id })
      .from(knowledgeChunkTable)
      .where(eq(knowledgeChunkTable.baseId, base.id))
      .limit(1)
      .get()
    if (!hasChunks) {
      continue
    }
    try {
      const config = resolveEmbeddingConfig(base.embedProviderId, base.embedModelId)
      const cacheKey = `${base.embedProviderId}:${base.embedModelId}`
      let vector = vectorCache.get(cacheKey)
      if (!vector) {
        const [embedded] = await embedTexts(config, [text])
        vector = Float32Array.from(embedded)
        vectorCache.set(cacheKey, vector)
      }
      const chunks = db
        .select()
        .from(knowledgeChunkTable)
        .where(
          and(
            eq(knowledgeChunkTable.baseId, base.id),
            eq(knowledgeChunkTable.embeddingDim, vector.length)
          )
        )
        .all()
      if (chunks.length === 0) {
        continue
      }
      const docNames = new Map(
        db
          .select({ id: knowledgeDocTable.id, name: knowledgeDocTable.name })
          .from(knowledgeDocTable)
          .where(eq(knowledgeDocTable.baseId, base.id))
          .all()
          .map((row) => [row.id, row.name])
      )
      const baseName = base.name
      const scored = chunks
        .map((chunk) => ({
          baseId: base.id,
          baseName,
          docId: chunk.docId,
          docName: docNames.get(chunk.docId) ?? '',
          chunkIndex: chunk.chunkIndex,
          score: cosineSimilarity(vector, decodeVector(chunk.embedding as Buffer)),
          text: chunk.content
        }))
        .sort((left, right) => right.score - left.score)
        .slice(0, base.topK)
      hits.push(...scored)
    } catch (error) {
      degraded.push({ baseName: base.name, message: (error as Error).message })
    }
  }

  /* 全局按分数排序，并限制注入正文总量 */
  hits.sort((left, right) => right.score - left.score)
  const limited: KnowledgeRetrieval['hits'] = []
  const maxChars = options?.maxChars ?? KNOWLEDGE_CONTEXT_MAX_CHARS
  let total = 0
  for (const hit of hits) {
    if (limited.length > 0 && total + hit.text.length > maxChars) {
      break
    }
    limited.push(hit)
    total += hit.text.length
  }
  return { hits: limited, degraded }
}

/* 向量检测：单库检索并直接返回命中，失败抛出可读错误 */
export async function searchKnowledgeBase(baseId: number, query: string): Promise<KnowledgeHit[]> {
  if (!getKnowledgeBaseRow(baseId)) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  const text = (query ?? '').trim()
  if (!text) {
    return []
  }
  const result = await retrieveKnowledge([baseId], text, { maxChars: Number.MAX_SAFE_INTEGER })
  if (result.degraded.length > 0) {
    throw new Error(result.degraded[0].message)
  }
  return result.hits
}
