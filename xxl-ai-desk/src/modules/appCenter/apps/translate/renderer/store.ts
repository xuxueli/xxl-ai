/*
 * 翻译应用状态：设置、当前翻译会话态与流式事件处理（不持久化历史）。
 * @author xuxueli 2026-12-19
 */

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import { writeClipboard } from '@modules/common/renderer/utils/clipboard'
import {
  AUTO_LANGUAGE,
  TRANSLATE_TEXT_MAX_CHARS,
  type TranslateSettings,
  type TranslateSettingsPatch,
  type TranslateStreamEvent,
  type TranslateStyle
} from '../shared'

/* 翻译应用内部菜单标识 */
export type TranslateMenuKey = 'text' | 'settings'

export const useTranslateStore = defineStore('translateApp', () => {
  /* 翻译设置 */
  const settings = ref<TranslateSettings | null>(null)
  /* 设置是否已加载 */
  const initialized = ref(false)
  /* 原文与译文（仅内存当前会话） */
  const inputText = ref('')
  const outputText = ref('')
  /* 当前语言与风格 */
  const sourceLang = ref(AUTO_LANGUAGE)
  const targetLang = ref('zh-CN')
  const style = ref<TranslateStyle>('general')
  /* 翻译状态 */
  const translating = ref(false)
  const activeRequestId = ref('')
  const error = ref('')

  /* 当前字符数是否超限 */
  const overLimit = computed(() => inputText.value.length > TRANSLATE_TEXT_MAX_CHARS)

  /* 加载设置并初始化页面语言 / 风格 */
  async function ensureLoaded(): Promise<void> {
    if (initialized.value) {
      return
    }
    const loaded = await api.translate.getSettings()
    settings.value = loaded
    sourceLang.value = loaded.sourceLang
    targetLang.value = loaded.targetLang
    style.value = loaded.style
    initialized.value = true
  }

  /* 保存设置补丁 */
  async function saveSettings(patch: TranslateSettingsPatch): Promise<TranslateSettings> {
    const saved = await api.translate.saveSettings(patch)
    settings.value = saved
    return saved
  }

  /* 处理主进程流式事件：只接收当前请求 */
  function handleEvent(event: TranslateStreamEvent): void {
    if (!event || event.requestId !== activeRequestId.value) {
      return
    }
    if (event.type === 'delta') {
      outputText.value += event.text
      return
    }
    translating.value = false
    activeRequestId.value = ''
    if (event.type === 'done') {
      outputText.value = event.text
      void copyIfNeeded()
      return
    }
    if (event.type === 'aborted') {
      outputText.value = event.text
      return
    }
    error.value = event.message || t('translate.error.failed')
  }

  /* 自动复制译文：失败静默忽略，避免打断翻译结果展示 */
  async function copyIfNeeded(): Promise<void> {
    if (!settings.value?.autoCopy || !outputText.value) {
      return
    }
    await writeClipboard(outputText.value)
  }

  /* 发起翻译 */
  async function translate(): Promise<void> {
    if (translating.value) {
      return
    }
    error.value = ''
    if (!inputText.value.trim()) {
      error.value = t('translate.error.textRequired')
      return
    }
    if (overLimit.value) {
      error.value = t('translate.error.textTooLong', [TRANSLATE_TEXT_MAX_CHARS])
      return
    }
    try {
      await ensureLoaded()
    } catch (err) {
      error.value = (err as Error).message || t('translate.error.failed')
      return
    }
    if (!settings.value?.providerId || !settings.value?.modelId) {
      error.value = t('translate.error.modelNotConfigured')
      return
    }
    const requestId = `translate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    activeRequestId.value = requestId
    translating.value = true
    outputText.value = ''
    try {
      await api.translate.run({
        requestId,
        text: inputText.value,
        sourceLang: sourceLang.value,
        targetLang: targetLang.value,
        style: style.value
      })
    } catch (err) {
      if (activeRequestId.value === requestId) {
        translating.value = false
        activeRequestId.value = ''
        error.value = (err as Error).message || t('translate.error.failed')
      }
    }
  }

  /* 停止当前翻译 */
  async function abort(): Promise<void> {
    if (!activeRequestId.value) {
      return
    }
    await api.translate.abort(activeRequestId.value)
  }

  /* 清空原文与译文 */
  function clear(): void {
    if (translating.value) {
      void abort()
    }
    inputText.value = ''
    outputText.value = ''
    error.value = ''
  }

  /* 交换语言：源语言为自动检测时用目标语言回填，另一侧回退中英常用组合 */
  function swapLanguages(): void {
    const previousSource = sourceLang.value
    const previousTarget = targetLang.value
    if (previousSource === AUTO_LANGUAGE) {
      sourceLang.value = previousTarget
      targetLang.value = previousTarget === 'zh-CN' ? 'en' : 'zh-CN'
      return
    }
    sourceLang.value = previousTarget
    targetLang.value = previousSource
  }

  return {
    settings,
    initialized,
    inputText,
    outputText,
    sourceLang,
    targetLang,
    style,
    translating,
    error,
    overLimit,
    ensureLoaded,
    saveSettings,
    handleEvent,
    translate,
    abort,
    clear,
    swapLanguages
  }
})
