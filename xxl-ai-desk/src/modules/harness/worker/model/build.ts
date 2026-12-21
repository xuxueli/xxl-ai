/*
 * 供应商 → Pi Models 构建：把已配置的供应商统一转换为 OpenAI 兼容的 Pi Models 集合。
 * 含 BaseURL 归一化、{session} 请求头占位替换、本地/内网服务免 Key 兜底。
 * Harness / Bot / Translate Worker 共用这份唯一适配实现。
 * @author xuxueli 2026-11-29
 */

import type {
  Api,
  Model,
  MutableModels,
  ProviderStreams,
  StreamOptions
} from '@earendil-works/pi-ai'
import { normalizeBaseUrl, USER_AGENT } from '@modules/common/shared/providerUrl'
import { CONTEXT_WINDOW_DEFAULT, isMultimodalModel, isReasoningModel } from '@modules/common/shared/model'
import type { ProviderModelConfig } from '../../shared/provider'

/* 请求头中的会话占位符：按实际会话 ID 替换 */
const SESSION_PLACEHOLDER = '{session}'

/* 默认计费（供应商未提供时用零值占位，不影响本地对话） */
const DEFAULT_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

/* 默认请求超时：统一 2 分钟，覆盖 Pi / OpenAI Node SDK 的 10 分钟默认值 */
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000

/* 移除 Pi 在未开启推理时强行注入的关闭思考字段（遵循 thinkingLevelMap.off = null 约定） */
function stripForcedThinkingOff(payload: unknown): unknown {
  /* 非对象请求体直接透传 */
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return payload
  }
  const body = { ...(payload as Record<string, unknown>) }
  /* zai 风格：thinking: { type: 'disabled' } */
  const thinking = body.thinking
  if (
    thinking &&
    typeof thinking === 'object' &&
    (thinking as { type?: unknown }).type === 'disabled'
  ) {
    delete body.thinking
  }
  /* qwen 风格：enable_thinking: false */
  if (body.enable_thinking === false) {
    delete body.enable_thinking
  }
  /* qwen-chat-template 风格：chat_template_kwargs.enable_thinking: false */
  const chatTemplate = body.chat_template_kwargs
  if (
    chatTemplate &&
    typeof chatTemplate === 'object' &&
    (chatTemplate as { enable_thinking?: unknown }).enable_thinking === false
  ) {
    delete body.chat_template_kwargs
  }
  /* together 风格：reasoning: { enabled: false } */
  const reasoning = body.reasoning
  if (
    reasoning &&
    typeof reasoning === 'object' &&
    (reasoning as { enabled?: unknown }).enabled === false
  ) {
    delete body.reasoning
  }
  return body
}

/* 注入默认超时，并保证 thinkingLevelMap.off = null 时不发送关闭思考参数 */
function wrapProviderApi(api: ProviderStreams): ProviderStreams {
  const decorate = <T extends StreamOptions>(
    model: Model<Api>,
    options: T | undefined,
    thinkingOff: boolean
  ): T => {
    const base = { timeoutMs: DEFAULT_REQUEST_TIMEOUT_MS, ...options } as T
    /* 显式开启推理或模型未声明 off: null 时不干预请求体 */
    if (!thinkingOff || model.thinkingLevelMap?.off !== null) {
      return base
    }
    const prev = options?.onPayload
    return {
      ...base,
      onPayload: async (payload, targetModel) => {
        const cleaned = stripForcedThinkingOff(payload)
        return prev ? await prev(cleaned, targetModel) : cleaned
      }
    }
  }
  return {
    ...api,
    stream: (model, context, options) => {
      const effort = (options as { reasoningEffort?: unknown } | undefined)?.reasoningEffort
      return api.stream(model, context, decorate(model, options, !effort || effort === 'off'))
    },
    streamSimple: (model, context, options) => {
      const reasoning = options?.reasoning as unknown
      const thinkingOff = !reasoning || reasoning === 'off'
      /* off: null 时 pi-ai 会把显式 'off' 向上夹取为开启思考；归一为 undefined 后交由剥离逻辑处理 */
      const normalized =
        reasoning === 'off' && model.thinkingLevelMap?.off === null
          ? ({ ...options, reasoning: undefined } as typeof options)
          : options
      return api.streamSimple(model, context, decorate(model, normalized, thinkingOff))
    }
  }
}

/*
 * 解析请求Header：{session} 占位符按会话ID替换（语义同平台 LlmModelFactory）。
 * 会话ID为空时跳过带占位符的Header，避免透传空会话头。
 */
function buildRequestHeaders(
  headers: Record<string, string>,
  sessionId?: number
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [rawKey, rawValue] of Object.entries(headers ?? {})) {
    const key = rawKey.trim()
    if (!key) {
      continue
    }
    const value = rawValue ?? ''
    if (value.includes(SESSION_PLACEHOLDER)) {
      if (!sessionId) {
        continue
      }
      result[key] = value.split(SESSION_PLACEHOLDER).join(String(sessionId))
    } else {
      result[key] = value
    }
  }
  return result
}

/*
 * 判断是否为本地/内网地址：本地/内网服务（如 Ollama、LM Studio、vLLM）通常不需要 API Key。
 */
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

/*
 * 将已配置的供应商转换为 Pi 的 Models 集合。
 * 统一按 OpenAI 兼容协议（openai-completions）接入，覆盖 DeepSeek / Ollama / OpenCode 等。
 * 自定义请求Header（含 {session} 占位）挂到每个模型上，由 Pi 在请求时合并；
 * 并统一覆盖为 USER_AGENT，标识 Desk 客户端。
 */
export async function buildModels(configs: ProviderModelConfig[]): Promise<MutableModels> {
  const { createModels, createProvider } = await import('@earendil-works/pi-ai')
  const { openAICompletionsApi } = await import(
    '@earendil-works/pi-ai/api/openai-completions.lazy'
  )

  const models = createModels()

  for (const config of configs) {
    /* Pi 供应商 id 为字符串：数据库自增 id 在此边界转字符串 */
    const providerId = String(config.id)
    const requestHeaders = buildRequestHeaders(config.headers, config.sessionId)
    /* 覆盖 Pi 内置默认 User-Agent（模型 headers 优先级高于内置默认）并压过自定义同名头，统一标识 */
    requestHeaders['User-Agent'] = USER_AGENT
    const hasHeaders = Object.keys(requestHeaders).length > 0
    const baseUrl = normalizeBaseUrl(config.baseUrl)
    /* 本地/内网服务免 Key：Pi 对空 Key 会直接报错，补占位值（本地服务通常忽略 Authorization） */
    const apiKey = config.apiKey || (isLocalBaseUrl(baseUrl) ? 'not-required' : '')

    const list: Model<'openai-completions'>[] = config.models.map((model) => {
      /* 仅选中推理标签的模型开启推理，其余模型不发送推理参数 */
      const reasoning = isReasoningModel(model)
      const multimodal = isMultimodalModel(model)
      return {
        id: model.id,
        name: model.id,
        api: 'openai-completions',
        provider: providerId,
        baseUrl,
        reasoning,
        /* Default 不显式发送关闭参数，交由供应商按默认行为处理 */
        ...(reasoning ? { thinkingLevelMap: { off: null } } : {}),
        input: multimodal ? ['text', 'image'] : ['text'],
        cost: { ...DEFAULT_COST },
        contextWindow: model.contextWindow || CONTEXT_WINDOW_DEFAULT,
        /* Pi 类型必填；0 表示不发送 max_tokens，由供应商使用默认值 */
        maxTokens: 0,
        ...(hasHeaders ? { headers: requestHeaders } : {})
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
        api: wrapProviderApi(openAICompletionsApi())
      })
    )
  }

  return models
}
