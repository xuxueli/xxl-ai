/*
 * 文件类型单一来源：图片 / 音视频 / 字幕的扩展名、MIME 与类别判定，
 * 以及工作区文件引用（上传 / 消息附件 / 文件卡片）的分类与结构。
 * 供渲染层预览、消息展示与主进程 `desk-file` 响应共用。
 */

/* 媒体类别 */
export type MediaKind = 'video' | 'audio'

/* 工作区文件分类：用于文件卡片图标与展示 */
export type FileKind = 'image' | 'text' | 'markdown' | 'pdf' | 'word' | 'excel' | 'ppt' | 'other'

/* 工作区文件引用：上传结果、消息附件与 Markdown 文件卡片共用 */
export interface WorkspaceFile {
  /* 文件名（含扩展名） */
  name: string
  /* 工作区内绝对路径 */
  path: string
  /* 字节数 */
  size: number
  /* 分类 */
  kind: FileKind
}

/* 扩展名 → 图片 MIME */
const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.apng': 'image/apng',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
}

/* 支持的图片扩展名（由 MIME 表派生，供文件选择框与图片校验共用） */
export const IMAGE_EXTENSIONS = Object.keys(IMAGE_TYPES)

/* 扩展名 → 媒体类别 + MIME */
const MEDIA_TYPES: Record<string, { kind: MediaKind; mime: string }> = {
  '.mp4': { kind: 'video', mime: 'video/mp4' },
  '.m4v': { kind: 'video', mime: 'video/x-m4v' },
  '.webm': { kind: 'video', mime: 'video/webm' },
  '.ogv': { kind: 'video', mime: 'video/ogg' },
  '.mov': { kind: 'video', mime: 'video/quicktime' },
  '.mp3': { kind: 'audio', mime: 'audio/mpeg' },
  '.wav': { kind: 'audio', mime: 'audio/wav' },
  '.ogg': { kind: 'audio', mime: 'audio/ogg' },
  '.oga': { kind: 'audio', mime: 'audio/ogg' },
  '.opus': { kind: 'audio', mime: 'audio/ogg' },
  '.weba': { kind: 'audio', mime: 'audio/webm' },
  '.m4a': { kind: 'audio', mime: 'audio/mp4' },
  '.m4b': { kind: 'audio', mime: 'audio/mp4' },
  '.aac': { kind: 'audio', mime: 'audio/aac' },
  '.flac': { kind: 'audio', mime: 'audio/flac' }
}

/* 扩展名 → 字幕 MIME（track 仅支持 WebVTT） */
const SUBTITLE_TYPES: Record<string, string> = {
  '.vtt': 'text/vtt'
}

/* 取扩展名（小写含点，忽略 query / hash） */
function extensionOf(value: string): string {
  const clean = value.split(/[?#]/)[0] ?? ''
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot).toLowerCase() : ''
}

/* 文本 / 代码类扩展名：按纯文本卡片展示 */
const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.log',
  '.csv',
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.less',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.vue',
  '.py',
  '.java',
  '.go',
  '.rs',
  '.sql',
  '.sh',
  '.bat',
  '.ps1',
  '.ini',
  '.toml',
  '.conf',
  '.properties'
])

/* Markdown 扩展名 */
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown'])

/* 办公文档扩展名 */
const WORD_EXTENSIONS = new Set(['.doc', '.docx', '.rtf', '.odt'])
const EXCEL_EXTENSIONS = new Set(['.xls', '.xlsx', '.ods'])
const PPT_EXTENSIONS = new Set(['.ppt', '.pptx', '.odp'])

/* 文件名 → 工作区文件分类：未知类型统一归入 other */
export function fileKindOf(value: string): FileKind {
  const extension = extensionOf(value)
  if (IMAGE_TYPES[extension]) {
    return 'image'
  }
  if (MARKDOWN_EXTENSIONS.has(extension)) {
    return 'markdown'
  }
  if (TEXT_EXTENSIONS.has(extension)) {
    return 'text'
  }
  if (extension === '.pdf') {
    return 'pdf'
  }
  if (WORD_EXTENSIONS.has(extension)) {
    return 'word'
  }
  if (EXCEL_EXTENSIONS.has(extension)) {
    return 'excel'
  }
  if (PPT_EXTENSIONS.has(extension)) {
    return 'ppt'
  }
  return 'other'
}

/* 图片 MIME（非图片返回空串） */
export function imageMimeOf(value: string): string {
  return IMAGE_TYPES[extensionOf(value)] ?? ''
}

/* 判定媒体类别：支持普通路径/URL 与 data:video|audio 内联数据；非媒体返回 null */
export function mediaKindOf(value: string): MediaKind | null {
  const inline = /^data:(video|audio)\//i.exec(value)
  if (inline) {
    return inline[1].toLowerCase() as MediaKind
  }
  return MEDIA_TYPES[extensionOf(value)]?.kind ?? null
}

/* 媒体 MIME（非媒体返回空串） */
export function mediaMimeOf(value: string): string {
  return MEDIA_TYPES[extensionOf(value)]?.mime ?? ''
}

/* 字幕 MIME（非字幕返回空串） */
export function subtitleMimeOf(value: string): string {
  return SUBTITLE_TYPES[extensionOf(value)] ?? ''
}

/* 文件 MIME 汇总：供 desk-file 协议按扩展名返回 Content-Type */
export function mimeOf(value: string): string {
  return imageMimeOf(value) || mediaMimeOf(value) || subtitleMimeOf(value)
}
