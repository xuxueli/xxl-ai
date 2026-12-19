/*
 * 翻译设置服务：读写 desk_app_setting.config，复用应用中心配置存储。
 * @author xuxueli 2026-12-19
 */

import { getAppConfig, patchAppConfig } from '@modules/appCenter/appCenter/main'
import { defaultSessionTarget } from '@modules/settings/provider/main'
import { getSettings } from '@modules/settings/settings/main'
import {
  AUTO_LANGUAGE,
  isSourceLanguage,
  isTranslateLanguage,
  TRANSLATE_CUSTOM_INSTRUCTION_MAX_CHARS,
  TRANSLATE_GLOSSARY_MAX_CHARS,
  TRANSLATE_STYLES,
  type TranslateSettings,
  type TranslateSettingsPatch,
  type TranslateStyle
} from '../shared'

/* 应用配置键 */
const APP_ID = 'translate'

/* 布尔配置读取：仅接受显式布尔值 */
function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/* 数值配置读取：非负整数 */
function readPositiveInteger(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

/* 字符串配置读取并限长 */
function readString(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') {
    return fallback
  }
  return value.slice(0, maxLength)
}

/* 风格归一 */
function normalizeStyle(value: unknown, fallback: TranslateStyle): TranslateStyle {
  return typeof value === 'string' && (TRANSLATE_STYLES as readonly string[]).includes(value)
    ? (value as TranslateStyle)
    : fallback
}

/* 默认目标语言：按界面语言推断 */
function defaultTargetLang(): string {
  return getSettings().language === 'en' ? 'en' : 'zh-CN'
}

/* 默认设置 */
function defaultSettings(): TranslateSettings {
  const target = defaultSessionTarget()
  return {
    providerId: target.providerId,
    modelId: target.modelId,
    sourceLang: AUTO_LANGUAGE,
    targetLang: defaultTargetLang(),
    style: 'general',
    preserveFormat: true,
    stream: true,
    autoCopy: false,
    customInstruction: '',
    glossary: ''
  }
}

/* 归一化设置：逐字段校验并回退默认值 */
function normalizeSettings(raw: Record<string, unknown>): TranslateSettings {
  const defaults = defaultSettings()
  const sourceLang =
    typeof raw.sourceLang === 'string' && isSourceLanguage(raw.sourceLang)
      ? raw.sourceLang
      : defaults.sourceLang
  const targetLang =
    typeof raw.targetLang === 'string' && isTranslateLanguage(raw.targetLang)
      ? raw.targetLang
      : defaults.targetLang
  return {
    providerId: readPositiveInteger(raw.providerId, defaults.providerId),
    modelId: readString(raw.modelId, defaults.modelId, 200).trim(),
    sourceLang,
    targetLang,
    style: normalizeStyle(raw.style, defaults.style),
    preserveFormat: readBoolean(raw.preserveFormat, defaults.preserveFormat),
    stream: readBoolean(raw.stream, defaults.stream),
    autoCopy: readBoolean(raw.autoCopy, defaults.autoCopy),
    customInstruction: readString(
      raw.customInstruction ?? '',
      defaults.customInstruction,
      TRANSLATE_CUSTOM_INSTRUCTION_MAX_CHARS
    ).trim(),
    glossary: readString(
      raw.glossary ?? '',
      defaults.glossary,
      TRANSLATE_GLOSSARY_MAX_CHARS
    ).trim()
  }
}

/* 读取翻译设置 */
export function getTranslateSettings(): TranslateSettings {
  return normalizeSettings(getAppConfig(APP_ID))
}

/* 保存翻译设置：合并补丁后整体归一化写回 */
export function saveTranslateSettings(patch: TranslateSettingsPatch): TranslateSettings {
  const current = getTranslateSettings()
  const merged: Record<string, unknown> = {
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {})
  }
  const next = normalizeSettings(merged)
  patchAppConfig(APP_ID, { ...next })
  return next
}
