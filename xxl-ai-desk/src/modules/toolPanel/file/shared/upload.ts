/*
 * 会话上传允许的文件类型：系统文件选择框 filters 与主进程校验共用一份。
 * 只收录图片、文本 / Markdown 与常见办公文档，避免把任意二进制文件复制进工作区。
 * @author xuxueli 2026-12-06
 */

import { IMAGE_EXTENSIONS } from '@modules/common/shared/fileTypes'

/* 文本与 Markdown */
const TEXT_UPLOAD_EXTENSIONS = [
  'txt',
  'md',
  'markdown',
  'csv',
  'log',
  'json',
  'xml',
  'yaml',
  'yml',
  'html',
  'css',
  'js',
  'ts',
  'tsx',
  'jsx',
  'py',
  'java',
  'go',
  'rs',
  'sql',
  'sh'
]

/* 办公文档：Word / Excel / PPT / PDF 等 */
const OFFICE_UPLOAD_EXTENSIONS = [
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'pdf',
  'rtf',
  'odt',
  'ods',
  'odp'
]

/* 不带点的扩展名列表（Electron dialog filters 使用） */
export const UPLOAD_EXTENSIONS = [
  ...IMAGE_EXTENSIONS.map((item) => item.replace(/^\./, '')),
  ...TEXT_UPLOAD_EXTENSIONS,
  ...OFFICE_UPLOAD_EXTENSIONS
]

/* 带点的小写扩展名集合（主进程落盘前校验） */
export const UPLOAD_EXTENSION_SET = new Set(UPLOAD_EXTENSIONS.map((item) => `.${item}`))

/* 上传文件是否在允许范围内 */
export function isUploadExtension(value: string): boolean {
  const dot = value.lastIndexOf('.')
  return dot >= 0 && UPLOAD_EXTENSION_SET.has(value.slice(dot).toLowerCase())
}
