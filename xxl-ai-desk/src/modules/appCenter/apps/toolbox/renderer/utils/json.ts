/*
 * JSON 工具纯函数：格式化、压缩与解析错误定位。
 * 解析错误只返回原始信息与行列，展示文案由调用方国际化。
 * @author xuxueli 2026-11-29
 */

/* JSON 解析错误：message 为运行时原始信息，行列可能缺省，超限时置 tooLarge */
export interface JsonError {
  message: string
  line?: number
  column?: number
  tooLarge?: boolean
}

/* 最大处理字符数：与文本对比的行数上限同量级，超出后停止解析 / 序列化，避免阻塞界面 */
export const JSON_MAX_CHARS = 1_000_000

/* 超限错误：文案由调用方国际化 */
function tooLargeError(): JsonError {
  return { message: 'too-large', tooLarge: true }
}

/* 转换结果：空输入返回空串，不视为错误 */
export interface JsonResult {
  value: string
  error?: JsonError
}

/* 从解析异常中提取行列：优先使用运行时自带行列，其次按 position 反推 */
function parseError(text: string, error: unknown): JsonError {
  const message = error instanceof Error ? error.message : String(error)
  const lineColumn = /line (\d+) column (\d+)/.exec(message)
  if (lineColumn) {
    return { message, line: Number(lineColumn[1]), column: Number(lineColumn[2]) }
  }
  const position = /position (\d+)/.exec(message)
  if (!position) {
    return { message }
  }
  const index = Math.min(Number(position[1]), text.length)
  const before = text.slice(0, index)
  return {
    message,
    line: before.split('\n').length,
    column: index - before.lastIndexOf('\n')
  }
}

/* 解析并重新序列化：indent 为 0 时压缩 */
function transform(text: string, indent: number): JsonResult {
  const trimmed = text.trim()
  if (!trimmed) {
    return { value: '' }
  }
  if (trimmed.length > JSON_MAX_CHARS) {
    return { value: '', error: tooLargeError() }
  }
  try {
    return { value: JSON.stringify(JSON.parse(trimmed), null, indent) }
  } catch (error) {
    return { value: '', error: parseError(trimmed, error) }
  }
}

/* 格式化：按空格数缩进 */
export function formatJson(text: string, indent: number): JsonResult {
  return transform(text, indent)
}

/* 压缩：移除所有缩进与换行 */
export function minifyJson(text: string): JsonResult {
  return transform(text, 0)
}

/* 解析：空输入返回空值且不视为错误 */
export function parseJson(text: string): { value?: unknown; error?: JsonError } {
  const trimmed = text.trim()
  if (!trimmed) {
    return {}
  }
  if (trimmed.length > JSON_MAX_CHARS) {
    return { error: tooLargeError() }
  }
  try {
    return { value: JSON.parse(trimmed) }
  } catch (error) {
    return { error: parseError(trimmed, error) }
  }
}

/* 转义：按 JSON 字符串规则转义文本，结果不包裹引号 */
export function escapeJson(text: string): string {
  return text ? JSON.stringify(text).slice(1, -1) : ''
}

/* 去除转义：还原 \n、\t、\"、\\、\uXXXX 等序列 */
export function unescapeJson(text: string): string {
  if (!text) {
    return ''
  }
  return text.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (_, sequence: string) => {
    switch (sequence[0]) {
      case 'n':
        return '\n'
      case 'r':
        return '\r'
      case 't':
        return '\t'
      case 'b':
        return '\b'
      case 'f':
        return '\f'
      case 'u':
        return String.fromCharCode(parseInt(sequence.slice(1), 16))
      /* \"、\\、\/ 等直接去掉反斜杠 */
      default:
        return sequence
    }
  })
}
