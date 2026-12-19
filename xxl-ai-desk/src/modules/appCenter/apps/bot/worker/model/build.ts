/*
 * Bot 模型构建：把供应商配置转换为 Pi Models，自闭环于 Bot Worker。
 * @author xuxueli 2026-12-13
 */

import type { Model, MutableModels, ProviderStreams } from '@earendil-works/pi-ai'
import { normalizeBaseUrl, USER_AGENT } from '@modules/common/shared/providerUrl'
import { CONTEXT_WINDOW_DEFAULT, isMultimodalModel, isReasoningModel } from '@modules/common/shared/model'
import type { BotProviderConfig } from '../../shared/provider'

/* 默认计费占位 */
const DEFAULT_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

/* 默认请求超时（2 分钟） */
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000

/* 注入默认超时 */
function withDefaultTimeout(api: ProviderStreams): ProviderStreams {
  return {
    ...api,
    stream: (model, context, options) =>
      api.stream(model, context, { timeoutMs: DEFAULT_REQUEST_TIMEOUT_MS, ...options }),
    streamSimple: (model, context, options) =>
      api.streamSimple(model, context, { timeoutMs: DEFAULT_REQUEST_TIMEOUT_MS, ...options })
  }
}

/* 本地 / 内网地址免 Key */
function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase()
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === 'host.docker.internal' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    )
  } catch {
    return false
  }
}

/* 构建 Pi Models */
export async function buildModels(configs: BotProviderConfig[]): Promise<MutableModels> {
  const { createModels, createProvider } = await import('@earendil-works/pi-ai')
  const { openAICompletionsApi } = await import(
    '@earendil-works/pi-ai/api/openai-completions.lazy'
  )
  const models = createModels()
  for (const config of configs) {
    const providerId = String(config.id)
    const headers: Record<string, string> = { 'User-Agent': USER_AGENT }
    for (const [key, value] of Object.entries(config.headers ?? {})) {
      if (!key.trim() || !value) {
        continue
      }
      if (value.includes('{session}')) {
        if (config.sessionId) {
          headers[key.trim()] = value.split('{session}').join(String(config.sessionId))
        }
        continue
      }
      headers[key.trim()] = value
    }
    const baseUrl = normalizeBaseUrl(config.baseUrl)
    const apiKey = config.apiKey || (isLocalBaseUrl(baseUrl) ? 'not-required' : '')
    const list: Model<'openai-completions'>[] = config.models.map((model) => {
      const reasoning = isReasoningModel(model)
      const multimodal = isMultimodalModel(model)
      return {
        id: model.id,
        name: model.id,
        api: 'openai-completions',
        provider: providerId,
        baseUrl,
        reasoning,
        ...(reasoning ? { thinkingLevelMap: { off: null } } : {}),
        input: multimodal ? ['text', 'image'] : ['text'],
        cost: { ...DEFAULT_COST },
        contextWindow: model.contextWindow || CONTEXT_WINDOW_DEFAULT,
        maxTokens: 0,
        headers
      }
    })
    models.setProvider(
      createProvider({
        id: providerId,
        name: config.name,
        baseUrl,
        auth: {
          apiKey: {
            name: config.name,
            resolve: async () => ({ auth: { apiKey } })
          }
        },
        models: list,
        api: withDefaultTimeout(openAICompletionsApi())
      })
    )
  }
  return models
}
