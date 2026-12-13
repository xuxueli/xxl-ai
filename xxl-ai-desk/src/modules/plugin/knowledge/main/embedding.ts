/*
 * 嵌入请求：读取供应商配置，调用 OpenAI 兼容 /embeddings。
 * @author xuxueli 2026-12-13
 */

import { t } from '@modules/common/main/i18n'
import { normalizeBaseUrl, USER_AGENT } from '@modules/common/shared/providerUrl'
import { modelTypeOf } from '@modules/common/shared/model'
import { getProvider } from '@modules/settings/provider/main'

/* 单次请求批量条数 */
const EMBED_BATCH_SIZE = 16
/* 嵌入请求超时（毫秒） */
const EMBED_TIMEOUT_MS = 60_000

/* 已解析的嵌入配置 */
export interface EmbeddingConfig {
  providerName: string
  baseUrl: string
  apiKey: string
  headers: Record<string, string>
  modelId: string
}

/* 请求头：{session} 占位在知识库场景无会话，直接跳过 */
function requestHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [rawKey, rawValue] of Object.entries(headers ?? {})) {
    const key = rawKey.trim()
    if (!key || rawValue.includes('{session}')) {
      continue
    }
    result[key] = rawValue
  }
  return result
}

/* 解析并校验嵌入模型配置：供应商启用且模型类型为 embedding */
export function resolveEmbeddingConfig(providerId: number, modelId: string): EmbeddingConfig {
  const provider = getProvider(providerId)
  const id = (modelId ?? '').trim()
  if (!provider || !provider.enabled || !id) {
    throw new Error(t('knowledge.error.embedModelInvalid'))
  }
  const model = provider.models.find((item) => item.id === id)
  if (!model || modelTypeOf(model) !== 'embedding') {
    throw new Error(t('knowledge.error.embedModelInvalid'))
  }
  return {
    providerName: provider.name,
    baseUrl: normalizeBaseUrl(provider.baseUrl),
    apiKey: provider.apiKey,
    headers: requestHeaders(provider.headers),
    modelId: id
  }
}

/* 响应结构：只取向量与序号 */
interface EmbeddingResponse {
  data?: Array<{ embedding?: unknown; index?: number }>
}

/* 单批嵌入：请求失败 / 维度异常统一抛可读错误 */
async function embedBatch(config: EmbeddingConfig, texts: string[]): Promise<number[][]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), EMBED_TIMEOUT_MS)
  try {
    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/json',
      ...config.headers
    }
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`
    }
    const response = await fetch(`${config.baseUrl}/embeddings`, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify({ model: config.modelId, input: texts })
    })
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 300)
      throw new Error(
        t('knowledge.error.embedFailed', [
          config.providerName,
          config.modelId,
          `HTTP ${response.status}${detail ? `: ${detail}` : ''}`
        ])
      )
    }
    const payload = (await response.json()) as EmbeddingResponse
    const items = Array.isArray(payload.data) ? payload.data : []
    if (items.length !== texts.length) {
      throw new Error(
        t('knowledge.error.embedFailed', [config.providerName, config.modelId, '返回数量不一致'])
      )
    }
    /* 兼容服务端乱序返回：按 index 还原请求顺序 */
    const ordered = items
      .map((item, position) => ({ item, position }))
      .sort((left, right) => (left.item.index ?? left.position) - (right.item.index ?? right.position))
      .map(({ item }) => item)
    const vectors = ordered.map((item) => {
      if (!Array.isArray(item.embedding) || item.embedding.length === 0) {
        throw new Error(
          t('knowledge.error.embedFailed', [config.providerName, config.modelId, '向量为空'])
        )
      }
      return item.embedding.map((value) => Number(value))
    })
    const dimension = vectors[0].length
    if (vectors.some((vector) => vector.length !== dimension)) {
      throw new Error(
        t('knowledge.error.embedFailed', [config.providerName, config.modelId, '向量维度不一致'])
      )
    }
    return vectors
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      throw new Error(t('knowledge.error.embedTimeout', [config.providerName, config.modelId]))
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/* 批量嵌入：按固定批量串行请求 */
export async function embedTexts(config: EmbeddingConfig, texts: string[]): Promise<number[][]> {
  const vectors: number[][] = []
  for (let start = 0; start < texts.length; start += EMBED_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBED_BATCH_SIZE)
    vectors.push(...(await embedBatch(config, batch)))
  }
  return vectors
}

/* number[] → Float32Array 原始字节 */
export function encodeVector(vector: number[]): Buffer {
  const floats = Float32Array.from(vector)
  return Buffer.from(floats.buffer.slice(0))
}

/* BLOB → Float32Array */
export function decodeVector(value: Buffer): Float32Array {
  const copy = Buffer.from(value)
  return new Float32Array(copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength))
}

/* 余弦相似度 */
export function cosineSimilarity(left: Float32Array, right: Float32Array): number {
  const length = Math.min(left.length, right.length)
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] * left[index]
    rightNorm += right[index] * right[index]
  }
  if (leftNorm === 0 || rightNorm === 0) {
    return 0
  }
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm))
}
