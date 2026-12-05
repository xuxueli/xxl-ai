/*
 * 会话上传允许的文件类型：由工作区文件分类派生，系统文件选择框 filters 与主进程校验共用。
 * 只收录图片、文本 / Markdown、PDF 与常见办公文档，避免把任意二进制文件复制进工作区。
 * @author xuxueli 2026-12-06
 */

import { FILE_KIND_EXTENSIONS } from '@modules/common/shared/fileTypes'

/* 上传允许的分类：视频 / 音频 / 字幕不在会话附件范围内 */
const UPLOAD_KINDS = ['image', 'text', 'markdown', 'pdf', 'word', 'excel', 'ppt'] as const

/* 不带点的扩展名列表（Electron dialog filters 使用） */
export const UPLOAD_EXTENSIONS = UPLOAD_KINDS.flatMap((kind) =>
  FILE_KIND_EXTENSIONS[kind].map((item) => item.replace(/^\./, ''))
)

/* 带点的小写扩展名集合（主进程落盘前校验） */
export const UPLOAD_EXTENSION_SET = new Set(UPLOAD_EXTENSIONS.map((item) => `.${item}`))

/* 上传文件是否在允许范围内 */
export function isUploadExtension(value: string): boolean {
  const dot = value.lastIndexOf('.')
  return dot >= 0 && UPLOAD_EXTENSION_SET.has(value.slice(dot).toLowerCase())
}
