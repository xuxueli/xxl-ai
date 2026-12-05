/**
 * 工作区文件类型单一来源：分类、上传白名单、体积格式化与图片 / Markdown 判定。
 *
 * 会话附件卡片、文件树与 Markdown 文件链接均复用本文件。
 */

/** 工作区文件分类 */
export type FileKind = 'image' | 'audio' | 'video' | 'text' | 'markdown' | 'pdf' | 'word' | 'excel' | 'ppt' | 'other'

/** 分类 → 扩展名（含点） */
const FILE_KIND_EXTENSIONS: Record<Exclude<FileKind, 'other'>, string[]> = {
  image: ['.png', '.apng', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico', '.svg'],
  audio: ['.mp3', '.wav', '.ogg', '.oga', '.opus', '.weba', '.m4a', '.m4b', '.aac', '.flac'],
  video: ['.mp4', '.m4v', '.webm', '.ogv', '.mov', '.mkv'],
  text: [
    '.txt', '.log', '.csv', '.json', '.xml', '.yaml', '.yml', '.html', '.htm', '.css', '.scss', '.less',
    '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.py', '.java', '.go', '.rs', '.sql', '.sh',
    '.bat', '.ps1', '.ini', '.toml', '.conf', '.properties'
  ],
  markdown: ['.md', '.markdown'],
  pdf: ['.pdf'],
  word: ['.doc', '.docx', '.rtf', '.odt'],
  excel: ['.xls', '.xlsx', '.ods'],
  ppt: ['.ppt', '.pptx', '.odp']
}

/** 会话上传允许的分类 */
const UPLOAD_KINDS = ['image', 'audio', 'video', 'text', 'markdown', 'pdf', 'word', 'excel', 'ppt'] as const

/** 是否允许作为会话附件上传（含点小写扩展名集合） */
const UPLOAD_EXTENSION_SET = new Set(UPLOAD_KINDS.flatMap((kind) => FILE_KIND_EXTENSIONS[kind]))

/** 浏览器文件选择框 accept：不带点的扩展名列表 */
export const UPLOAD_ACCEPT = Array.from(UPLOAD_EXTENSION_SET)
  .map((extension) => extension.replace(/^\./, ''))
  .join(',')

/** 扩展名 → 分类：由分类表反向生成，避免两份清单 */
const KIND_BY_EXTENSION = new Map<string, FileKind>()
for (const [kind, extensions] of Object.entries(FILE_KIND_EXTENSIONS)) {
  for (const extension of extensions) {
    KIND_BY_EXTENSION.set(extension, kind as FileKind)
  }
}

/** 取小写扩展名（含点，忽略 query / hash） */
export function extensionOf(value: string): string {
  const clean = (value ?? '').split(/[?#]/)[0]
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot).toLowerCase() : ''
}

/** 文件名 → 工作区文件分类：未知类型归入 other */
export function fileKindOf(value: string): FileKind {
  return KIND_BY_EXTENSION.get(extensionOf(value)) ?? 'other'
}

/** 是否允许作为会话附件 */
export function isUploadName(value: string): boolean {
  return UPLOAD_EXTENSION_SET.has(extensionOf(value))
}

/** 是否为图片 */
export function isImageName(value: string): boolean {
  return fileKindOf(value) === 'image'
}

/** 是否为音频 */
export function isAudioName(value: string): boolean {
  return fileKindOf(value) === 'audio'
}

/** 是否为视频 */
export function isVideoName(value: string): boolean {
  return fileKindOf(value) === 'video'
}

/** 是否为 Markdown */
export function isMarkdownName(value: string): boolean {
  return fileKindOf(value) === 'markdown'
}

/** 是否为文本类（可只读预览） */
export function isTextName(value: string): boolean {
  const kind = fileKindOf(value)
  return kind === 'text' || kind === 'markdown'
}

/** 字节数 → 可读体积 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
