/*
 * 文本处理纯函数：行级清理、去重、排序与统计。
 * @author xuxueli 2026-11-29
 */

/* 文本操作 */
export type TextOperation = 'trim' | 'removeEmpty' | 'dedupe' | 'sort' | 'reverse' | 'numbering'

/* 文本统计 */
export interface TextStats {
  chars: number
  charsNoSpace: number
  words: number
  lines: number
}

/* 执行单项操作，返回处理后的文本 */
export function applyTextOperation(text: string, operation: TextOperation): string {
  const lines = text.split('\n')
  switch (operation) {
    case 'trim':
      return lines.map((line) => line.trim()).join('\n').trim()
    case 'removeEmpty':
      return lines.filter((line) => line.trim() !== '').join('\n')
    case 'dedupe': {
      const seen = new Set<string>()
      return lines
        .filter((line) => {
          if (seen.has(line)) {
            return false
          }
          seen.add(line)
          return true
        })
        .join('\n')
    }
    case 'sort':
      return [...lines].sort((left, right) => left.localeCompare(right)).join('\n')
    case 'reverse':
      return [...lines].reverse().join('\n')
    case 'numbering': {
      const width = String(lines.length).length
      return lines
        .map((line, index) => `${String(index + 1).padStart(width, ' ')}  ${line}`)
        .join('\n')
    }
  }
}

/* 统计文本：字符按 Unicode 码点计，词按英文词与单个汉字计 */
export function textStats(text: string): TextStats {
  const chars = Array.from(text)
  return {
    chars: chars.length,
    charsNoSpace: chars.filter((char) => !/\s/.test(char)).length,
    words: text.match(/[A-Za-z0-9_]+|[\u3400-\u9fff]/g)?.length ?? 0,
    lines: text === '' ? 0 : text.split('\n').length
  }
}
