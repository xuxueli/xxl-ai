/*
 * 文本对比纯函数：行级 LCS 差异，支持统一与并排两种展示结构。
 * 单侧行数超过上限或矩阵过大时返回 null，避免阻塞界面。
 * @author xuxueli 2026-11-29
 */

/* 单侧最大行数 */
export const DIFF_MAX_LINES = 2000

/* DP 矩阵最大单元格数（约 17MB Uint32，覆盖 2000 × 2000 行） */
const MAX_CELLS = 4_200_000

/* 差异行类型 */
export type DiffType = 'same' | 'remove' | 'add'

/* 差异行 */
export interface DiffLine {
  type: DiffType
  text: string
  /* 原文行号（新增行为空） */
  oldLine?: number
  /* 新文行号（删除行为空） */
  newLine?: number
}

/* 差异结果 */
export interface DiffResult {
  lines: DiffLine[]
  added: number
  removed: number
}

/* 并排展示行：左右各自可缺省 */
export interface DiffPair {
  left?: DiffLine
  right?: DiffLine
}

/* 文本 → 行数组：空文本视为无行 */
function toLines(text: string): string[] {
  return text === '' ? [] : text.split('\n')
}

/* 行级 LCS 对比 */
export function diffText(original: string, changed: string): DiffResult | null {
  const left = toLines(original)
  const right = toLines(changed)
  if (left.length > DIFF_MAX_LINES || right.length > DIFF_MAX_LINES) {
    return null
  }
  const width = right.length + 1
  if ((left.length + 1) * width > MAX_CELLS) {
    return null
  }

  /* 从后向前填表：dp[i][j] = LCS(left[i:], right[j:]) */
  const dp = new Uint32Array((left.length + 1) * width)
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      dp[i * width + j] =
        left[i] === right[j]
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1])
    }
  }

  /* 回溯生成差异行：相同优先，其次按剩余 LCS 较大的一侧推进 */
  const lines: DiffLine[] = []
  let added = 0
  let removed = 0
  let i = 0
  let j = 0
  let oldLine = 1
  let newLine = 1
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      lines.push({ type: 'same', text: left[i], oldLine, newLine })
      i += 1
      j += 1
      oldLine += 1
      newLine += 1
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      lines.push({ type: 'remove', text: left[i], oldLine })
      i += 1
      oldLine += 1
      removed += 1
    } else {
      lines.push({ type: 'add', text: right[j], newLine })
      j += 1
      newLine += 1
      added += 1
    }
  }
  while (i < left.length) {
    lines.push({ type: 'remove', text: left[i], oldLine })
    i += 1
    oldLine += 1
    removed += 1
  }
  while (j < right.length) {
    lines.push({ type: 'add', text: right[j], newLine })
    j += 1
    newLine += 1
    added += 1
  }
  return { lines, added, removed }
}

/* 并排结构：连续的新增 / 删除块按行对齐 */
export function pairDiff(lines: DiffLine[]): DiffPair[] {
  const pairs: DiffPair[] = []
  let index = 0
  while (index < lines.length) {
    if (lines[index].type === 'same') {
      pairs.push({ left: lines[index], right: lines[index] })
      index += 1
      continue
    }
    const removed: DiffLine[] = []
    const added: DiffLine[] = []
    while (index < lines.length && lines[index].type !== 'same') {
      if (lines[index].type === 'remove') {
        removed.push(lines[index])
      } else {
        added.push(lines[index])
      }
      index += 1
    }
    const count = Math.max(removed.length, added.length)
    for (let offset = 0; offset < count; offset += 1) {
      pairs.push({ left: removed[offset], right: added[offset] })
    }
  }
  return pairs
}

/* 差异行 → 可复制的统一文本 */
export function toUnifiedText(lines: DiffLine[]): string {
  return lines
    .map((line) => {
      const sign = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '
      return `${sign}${line.text}`
    })
    .join('\n')
}
