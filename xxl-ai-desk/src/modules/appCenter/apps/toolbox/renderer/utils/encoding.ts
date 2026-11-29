/*
 * 编码转换纯函数：Base64 / URL / HTML / Unicode 编解码。
 * 编解码失败只返回错误标记，展示文案由调用方国际化。
 * @author xuxueli 2026-11-29
 */

/* 编码类型 */
export type EncodingKind = 'base64' | 'url' | 'html' | 'unicode'

/* 转换方向 */
export type EncodingDirection = 'encode' | 'decode'

/* 完整转换模式 */
export type EncodingMode = `${EncodingKind}-${EncodingDirection}`

/* 转换结果：失败时 text 为空并标记错误 */
export interface EncodingResult {
  text: string
  failed: boolean
}

/* 字节 → Base64：分块构造二进制串，避免大文本栈溢出 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

/* Base64 → UTF-8 文本：按 fatal 解码，非法字节视为失败 */
function base64ToText(value: string): string {
  const binary = atob(value.replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

/* HTML 命名实体：仅覆盖常用字符，其余保留原样 */
const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0'
}

/* HTML 解码：支持命名实体与十进制 / 十六进制数值实体 */
function decodeHtml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (raw, body: string) => {
    if (body.startsWith('#')) {
      const hex = body[1] === 'x' || body[1] === 'X'
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
      if (!Number.isFinite(code) || code > 0x10ffff) {
        return raw
      }
      return String.fromCodePoint(code)
    }
    return HTML_ENTITIES[body.toLowerCase()] ?? raw
  })
}

/* Unicode 转义：非 ASCII 按 UTF-16 码元输出 \uXXXX，保留代理对 */
function encodeUnicode(value: string): string {
  let result = ''
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    result += code < 128 ? value[index] : `\\u${code.toString(16).padStart(4, '0')}`
  }
  return result
}

/* Unicode 反转义：兼容 \uXXXX 与 \u{XXXXX} */
function decodeUnicode(value: string): string {
  return value.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})/gi, (raw, braced?: string, plain?: string) => {
    const code = Number.parseInt(braced ?? plain ?? '', 16)
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : raw
  })
}

/* 按模式执行转换：空输入直接返回空结果 */
export function transformEncoding(mode: EncodingMode, input: string): EncodingResult {
  if (!input) {
    return { text: '', failed: false }
  }
  const [kind, direction] = mode.split('-') as [EncodingKind, EncodingDirection]
  try {
    if (kind === 'base64') {
      return {
        text:
          direction === 'encode'
            ? bytesToBase64(new TextEncoder().encode(input))
            : base64ToText(input),
        failed: false
      }
    }
    if (kind === 'url') {
      return {
        text: direction === 'encode' ? encodeURIComponent(input) : decodeURIComponent(input),
        failed: false
      }
    }
    if (kind === 'html') {
      return {
        text:
          direction === 'encode'
            ? input
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;')
            : decodeHtml(input),
        failed: false
      }
    }
    return {
      text: direction === 'encode' ? encodeUnicode(input) : decodeUnicode(input),
      failed: false
    }
  } catch {
    return { text: '', failed: true }
  }
}
