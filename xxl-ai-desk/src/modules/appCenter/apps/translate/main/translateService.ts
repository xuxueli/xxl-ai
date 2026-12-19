/*
 * 翻译服务：输入校验、模型目标解析、提示词组装与流式事件编排。
 * @author xuxueli 2026-12-19
 */

import { t } from '@modules/common/main/i18n'
import { getSettings } from '@modules/settings/settings/main'
import {
  isSourceLanguage,
  isTranslateLanguage,
  TRANSLATE_STYLES,
  TRANSLATE_TEXT_MAX_CHARS,
  type TranslateRunInput,
  type TranslateStreamEvent
} from '../shared'
import { resolveTranslateTarget } from './modelTarget'
import { buildTranslateSystemPrompt } from './prompt'
import { getTranslateSettings } from './settingsService'
import { abortTranslateRequest, runTranslateWorker } from './runtime'

/* 请求默认参数：低温度保证翻译稳定 */
const TRANSLATE_TEMPERATURE = 0.2
const TRANSLATE_MAX_TOKENS = 8192
const TRANSLATE_TIMEOUT_MS = 120_000

/* 生成请求标识：渲染层通常已传入 */
function generateRequestId(): string {
  return `translate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/* 归一化运行入参 */
function normalizeInput(raw: TranslateRunInput): TranslateRunInput {
  const style = (TRANSLATE_STYLES as readonly string[]).includes(raw?.style)
    ? raw.style
    : 'general'
  return {
    requestId:
      typeof raw?.requestId === 'string' && raw.requestId.trim()
        ? raw.requestId.trim()
        : generateRequestId(),
    text: typeof raw?.text === 'string' ? raw.text : '',
    sourceLang: typeof raw?.sourceLang === 'string' ? raw.sourceLang : 'auto',
    targetLang: typeof raw?.targetLang === 'string' ? raw.targetLang : '',
    style
  }
}

/* 校验入参：失败返回可读错误 */
function validateInput(input: TranslateRunInput): string {
  if (!input.text.trim()) {
    return t('translate.error.textRequired')
  }
  if (input.text.length > TRANSLATE_TEXT_MAX_CHARS) {
    return t('translate.error.textTooLong', [TRANSLATE_TEXT_MAX_CHARS])
  }
  if (!isSourceLanguage(input.sourceLang)) {
    return t('translate.error.sourceInvalid')
  }
  if (!isTranslateLanguage(input.targetLang)) {
    return t('translate.error.targetInvalid')
  }
  return ''
}

/*
 * 发起翻译：同步返回 requestId，结果通过事件回调推送。
 * 立即返回可避免 IPC invoke 与流式事件竞态。
 */
export function startTranslate(
  rawInput: TranslateRunInput,
  emit: (event: TranslateStreamEvent) => void
): { requestId: string } {
  const input = normalizeInput(rawInput)
  const requestId = input.requestId

  /* 校验与目标解析失败：异步推送错误，保证渲染层先拿到 requestId */
  const invalid = validateInput(input)
  if (invalid) {
    queueMicrotask(() => emit({ requestId, type: 'error', message: invalid }))
    return { requestId }
  }

  const settings = getTranslateSettings()
  const target = resolveTranslateTarget(settings)
  if ('error' in target) {
    queueMicrotask(() => emit({ requestId, type: 'error', message: target.error }))
    return { requestId }
  }

  const systemPrompt = buildTranslateSystemPrompt(settings, input)
  void runTranslateWorker(
    {
      requestId,
      provider: target.provider,
      modelId: target.modelId,
      systemPrompt,
      userText: input.text,
      language: getSettings().language,
      temperature: TRANSLATE_TEMPERATURE,
      maxTokens: TRANSLATE_MAX_TOKENS,
      timeoutMs: TRANSLATE_TIMEOUT_MS
    },
    (text) => {
      /* 关闭流式时只保留最终结果 */
      if (settings.stream) {
        emit({ requestId, type: 'delta', text })
      }
    }
  )
    .then((result) => {
      if (result.aborted) {
        emit({ requestId, type: 'aborted', text: result.content })
        return
      }
      emit({ requestId, type: 'done', text: result.content })
    })
    .catch((error) => {
      emit({
        requestId,
        type: 'error',
        message: (error as Error).message || t('translate.error.failed')
      })
    })

  return { requestId }
}

/* 中止翻译 */
export function stopTranslate(requestId: string): void {
  abortTranslateRequest(typeof requestId === 'string' ? requestId : '')
}
