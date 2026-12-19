/*
 * 翻译应用跨进程契约：设置、运行入参与流式事件。
 * @author xuxueli 2026-12-19
 */

/* 翻译风格 */
export const TRANSLATE_STYLES = [
  'general',
  'colloquial',
  'formal',
  'academic',
  'business'
] as const
export type TranslateStyle = (typeof TRANSLATE_STYLES)[number]

/* 单次输入字符上限 */
export const TRANSLATE_TEXT_MAX_CHARS = 10_000
/* 自定义补充要求字符上限 */
export const TRANSLATE_CUSTOM_INSTRUCTION_MAX_CHARS = 500
/* 术语表字符上限 */
export const TRANSLATE_GLOSSARY_MAX_CHARS = 4_000

/* 翻译设置：持久化于 desk_app_setting.config */
export interface TranslateSettings {
  /* 供应商主键，0 表示未选择 */
  providerId: number
  /* 模型 ID */
  modelId: string
  /* 默认源语言 */
  sourceLang: string
  /* 默认目标语言 */
  targetLang: string
  /* 默认翻译风格 */
  style: TranslateStyle
  /* 保留原文格式与换行 */
  preserveFormat: boolean
  /* 流式输出 */
  stream: boolean
  /* 完成后自动复制 */
  autoCopy: boolean
  /* 自定义补充要求 */
  customInstruction: string
  /* 术语表（每行 原文=译文） */
  glossary: string
}

/* 设置补丁 */
export type TranslateSettingsPatch = Partial<TranslateSettings>

/* 翻译运行入参 */
export interface TranslateRunInput {
  /* 请求标识：流式事件与中止按它关联 */
  requestId: string
  /* 待翻译原文 */
  text: string
  /* 源语言 */
  sourceLang: string
  /* 目标语言 */
  targetLang: string
  /* 本次翻译风格 */
  style: TranslateStyle
}

/* 主进程 → 渲染层流式事件 */
export type TranslateStreamEvent =
  | { requestId: string; type: 'delta'; text: string }
  | { requestId: string; type: 'done'; text: string }
  | { requestId: string; type: 'aborted'; text: string }
  | { requestId: string; type: 'error'; message: string }
