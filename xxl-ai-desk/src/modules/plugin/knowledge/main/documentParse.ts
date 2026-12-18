/*
 * 文档解析：统一转为 Markdown（txt/md 直接读取，其余使用 anydoc）。
 *   - anydoc 在本机完成转换，不发起网络请求；
 *   - 扫描版 PDF 默认 reject，需要 OCR 时提示用户。
 * @author xuxueli 2026-12-13
 */

import { readFile } from 'fs/promises'
import { t } from '@modules/common/main/i18n'

/* anydoc 错误码 */
interface ConvertError extends Error {
  code?: string
  pages?: number[]
}

/* 清洗 Markdown：去 BOM、统一换行、压缩连续空行 */
function normalizeMarkdown(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* 解析失败 → 可读提示 */
function describeParseError(error: ConvertError): Error {
  switch (error.code) {
    case 'needsOcr':
      return new Error(
        t('knowledge.error.parseNeedsOcr', [(error.pages ?? []).join(', ') || '-'])
      )
    case 'encrypted':
      return new Error(t('knowledge.error.parseEncrypted'))
    case 'unsupported':
      return new Error(t('knowledge.error.parseUnsupported'))
    case 'resourceLimit':
      return new Error(t('knowledge.error.parseResourceLimit'))
    default:
      return new Error(t('knowledge.error.parseFailed', [error.code || error.message]))
  }
}

/* 文档正文 → Markdown */
export async function parseDocument(path: string, fileType: string): Promise<string> {
  if (fileType === 'txt' || fileType === 'md') {
    return normalizeMarkdown(await readFile(path, 'utf8'))
  }
  try {
    /* 按需加载原生依赖：平台原生包缺失时仅解析失败，不阻断主进程启动 */
    const { toMarkdown } = await import('@firecrawl/anydoc')
    return normalizeMarkdown(await toMarkdown(path, { ocr: 'reject' }))
  } catch (error) {
    throw describeParseError(error as ConvertError)
  }
}
