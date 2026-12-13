/*
 * 知识库内置初始化：知识库表为空时创建默认知识库，绑定 Ollama 的 qwen3 嵌入模型。
 *   - 依赖供应商预置完成后再执行；
 *   - 找不到 Ollama 或嵌入模型时跳过，不阻断启动。
 * @author xuxueli 2026-12-13
 */

import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { listProviders } from '@modules/settings/provider/main'
import { modelTypeOf } from '@modules/common/shared/model'
import { DEFAULT_CHUNK_OVERLAP, DEFAULT_CHUNK_SIZE, DEFAULT_TOP_K } from '../shared'
import { knowledgeBaseTable } from './schema'

export function ensureDefaultKnowledgeBase(): void {
  const db = getDb()
  if (db.select({ id: knowledgeBaseTable.id }).from(knowledgeBaseTable).limit(1).get()) {
    return
  }
  const ollama = listProviders().find((item) => item.name === 'Ollama')
  if (!ollama) {
    return
  }
  /* 优先 qwen3 嵌入模型，缺失时回落该供应商第一个嵌入模型 */
  const embeddingModels = ollama.models.filter((item) => modelTypeOf(item) === 'embedding')
  const model =
    embeddingModels.find((item) => item.id.toLowerCase().includes('qwen3')) ?? embeddingModels[0]
  if (!model) {
    return
  }
  const now = new Date().toISOString()
  db.insert(knowledgeBaseTable)
    .values({
      name: t('knowledge.defaultName'),
      description: t('knowledge.defaultDescription'),
      embedProviderId: ollama.id,
      embedModelId: model.id,
      chunkSize: DEFAULT_CHUNK_SIZE,
      chunkOverlap: DEFAULT_CHUNK_OVERLAP,
      topK: DEFAULT_TOP_K,
      addTime: now,
      updateTime: now
    })
    .run()
}
