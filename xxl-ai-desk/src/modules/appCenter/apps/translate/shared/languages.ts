/*
 * 翻译语言清单：渲染层选项与 Prompt 语言名共用单一来源。
 * @author xuxueli 2026-12-19
 */

/* 源语言自动检测标识 */
export const AUTO_LANGUAGE = 'auto'

/* 翻译语言项 */
export interface TranslateLanguage {
  /* 语言标识（与 i18n 文案键一致） */
  code: string
  /* 注入 Prompt 的语言名称 */
  promptName: string
}

/* 常用翻译语言 */
export const TRANSLATE_LANGUAGES: TranslateLanguage[] = [
  { code: 'zh-CN', promptName: 'Simplified Chinese' },
  { code: 'zh-TW', promptName: 'Traditional Chinese' },
  { code: 'en', promptName: 'English' },
  { code: 'ja', promptName: 'Japanese' },
  { code: 'ko', promptName: 'Korean' },
  { code: 'fr', promptName: 'French' },
  { code: 'de', promptName: 'German' },
  { code: 'es', promptName: 'Spanish' },
  { code: 'ru', promptName: 'Russian' },
  { code: 'pt', promptName: 'Portuguese' },
  { code: 'it', promptName: 'Italian' },
  { code: 'ar', promptName: 'Arabic' },
  { code: 'th', promptName: 'Thai' },
  { code: 'vi', promptName: 'Vietnamese' },
  { code: 'id', promptName: 'Indonesian' },
  { code: 'ms', promptName: 'Malay' },
  { code: 'tr', promptName: 'Turkish' },
  { code: 'nl', promptName: 'Dutch' },
  { code: 'pl', promptName: 'Polish' },
  { code: 'uk', promptName: 'Ukrainian' }
]

/* 语言集合：读写边界校验用 */
const LANGUAGE_CODES = new Set(TRANSLATE_LANGUAGES.map((language) => language.code))

/* 是否有效目标语言 */
export function isTranslateLanguage(code: string): boolean {
  return LANGUAGE_CODES.has(code)
}

/* 是否有效源语言（含自动检测） */
export function isSourceLanguage(code: string): boolean {
  return code === AUTO_LANGUAGE || LANGUAGE_CODES.has(code)
}

/* 语言显示名称：Prompt 内使用英文名，缺失值回退自动检测 */
export function languagePromptName(code: string): string {
  if (code === AUTO_LANGUAGE) {
    return 'the detected source language'
  }
  return TRANSLATE_LANGUAGES.find((language) => language.code === code)?.promptName ?? code
}
