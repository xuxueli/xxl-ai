/*
 * 文件类型单一来源：图片 / 音视频 / 字幕的扩展名、MIME 与类别判定，
 * 以及工作区文件引用（上传 / 消息附件 / 文件卡片）的分类与结构。
 * 供渲染层预览、消息展示与主进程 `desk-file` 响应共用。
 */

/* 媒体类别 */
export type MediaKind = 'video' | 'audio'

/* 工作区文件分类：用于文件卡片图标与展示 */
export type FileKind = 'image' | 'audio' | 'video' | 'text' | 'markdown' | 'pdf' | 'word' | 'excel' | 'ppt' | 'other'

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
  '.mkv': { kind: 'video', mime: 'video/x-matroska' },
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
const TEXT_EXTENSIONS = [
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
]

/* 工作区文件分类 → 扩展名单一来源：分类判定与上传允许列表共用 */
export const FILE_KIND_EXTENSIONS: Record<Exclude<FileKind, 'other'>, string[]> = {
  image: IMAGE_EXTENSIONS,
  audio: Object.keys(MEDIA_TYPES).filter((extension) => MEDIA_TYPES[extension].kind === 'audio'),
  video: Object.keys(MEDIA_TYPES).filter((extension) => MEDIA_TYPES[extension].kind === 'video'),
  markdown: ['.md', '.markdown'],
  text: TEXT_EXTENSIONS,
  pdf: ['.pdf'],
  word: ['.doc', '.docx', '.rtf', '.odt'],
  excel: ['.xls', '.xlsx', '.ods'],
  ppt: ['.ppt', '.pptx', '.odp']
}

/* 扩展名 → 分类：由 FILE_KIND_EXTENSIONS 反向生成，避免两份清单 */
const KIND_BY_EXTENSION = new Map<string, FileKind>()
for (const [kind, extensions] of Object.entries(FILE_KIND_EXTENSIONS)) {
  for (const extension of extensions) {
    KIND_BY_EXTENSION.set(extension, kind as FileKind)
  }
}

/* 文件名 → 工作区文件分类：未知类型统一归入 other */
export function fileKindOf(value: string): FileKind {
  return KIND_BY_EXTENSION.get(extensionOf(value)) ?? 'other'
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
