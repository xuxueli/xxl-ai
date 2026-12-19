/*
 * 翻译提示词组装：语言、风格、格式保留、术语表与自定义补充要求。
 * @author xuxueli 2026-12-19
 */

import {
  AUTO_LANGUAGE,
  languagePromptName,
  type TranslateRunInput,
  type TranslateSettings,
  type TranslateStyle
} from '../shared'

/* 风格指令：只影响表达方式，不改变“只输出译文”的硬约束 */
const STYLE_INSTRUCTIONS: Record<TranslateStyle, string> = {
  general: 'Use clear, natural, idiomatic language suitable for general readers.',
  colloquial: 'Use a natural conversational tone, as in everyday speech.',
  formal: 'Use a polished, formal register suitable for professional communication.',
  academic: 'Use precise academic language and keep technical terminology rigorous.',
  business: 'Use concise, professional business language.'
}

/* 组装系统提示词 */
export function buildTranslateSystemPrompt(
  settings: TranslateSettings,
  input: TranslateRunInput
): string {
  const target = languagePromptName(input.targetLang)
  const sourcePart =
    input.sourceLang === AUTO_LANGUAGE
      ? `Translate the user's text into ${target}. Detect the source language automatically.`
      : `Translate the user's text from ${languagePromptName(input.sourceLang)} into ${target}.`

  const lines = [
    'You are a professional translator.',
    sourcePart,
    'Rules:',
    '- Output only the translated text. Do not add explanations, notes, quotes, or the original text.',
    '- Preserve the meaning, tone, and important terminology of the original.',
    settings.preserveFormat
      ? '- Preserve the original line breaks, paragraphs, lists, Markdown, URLs, code blocks, numbers, and placeholders.'
      : '- Keep lists, Markdown, URLs, code blocks, numbers, and placeholders intact; paragraph breaks may be adjusted for natural flow.',
    `- ${STYLE_INSTRUCTIONS[input.style]}`,
    '- If the text is already in the target language, return it unchanged.'
  ]

  if (settings.glossary) {
    lines.push('', 'Terminology (use these translations exactly when applicable):', settings.glossary)
  }
  if (settings.customInstruction) {
    lines.push('', 'Additional user preference:', settings.customInstruction)
  }
  return lines.join('\n')
}
