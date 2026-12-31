/*
 * Markdown 安全裁剪：超长时按行边界回退，避免半句腰斩与格式破损。
 *   - 优先回退到最后一个完整换行符；保留不足一半（单行超长文本）时退化为硬截断保底；
 *   - 回退至未闭合的代码围栏行之前；剥离末尾没有正文的孤立二级标题。
 *
 * @author xuxueli 2026-12-31
 */

/* 代码围栏行匹配：最多 3 个前导空格 + 至少 3 个反引号或波浪号 */
const FENCE_LINE_RE = /^\s{0,3}(`{3,}|~{3,})(.*)$/

/* 剥离末尾连续没有正文的孤立二级标题 */
const TRAILING_HEADING_RE = /(?:\n## [^\n]+)+\s*$/

/* 按码点裁剪 Markdown：不劈开代理对，超长时优雅回退到完整行 */
export function clipMarkdown(raw: string, maxChars: number): string {
  const chars = Array.from((raw ?? '').trim())
  if (maxChars <= 0) {
    return ''
  }
  if (chars.length <= maxChars) {
    return chars.join('')
  }

  /* 1. 优先回退到最后一个完整换行符；保留不足一半时硬截断保底 */
  const prefix = chars.slice(0, maxChars).join('')
  const lastNewline = prefix.lastIndexOf('\n')
  let clipped =
    lastNewline >= Math.floor(maxChars * 0.5)
      ? prefix.slice(0, lastNewline).trimEnd()
      : prefix.trimEnd()

  /* 2. 代码围栏自愈：若存在未闭合围栏，退回至该围栏行之前 */
  const lines = clipped.split('\n')
  let openIndex = -1
  let openChar = ''
  let openLength = 0
  for (let index = 0; index < lines.length; index += 1) {
    const match = FENCE_LINE_RE.exec(lines[index])
    if (!match) {
      continue
    }
    const marker = match[1]
    if (openIndex === -1) {
      openIndex = index
      openChar = marker[0]
      openLength = marker.length
    } else if (marker[0] === openChar && marker.length >= openLength && !match[2].trim()) {
      openIndex = -1
    }
  }
  if (openIndex > 0) {
    clipped = lines.slice(0, openIndex).join('\n').trimEnd()
  }

  /* 3. 剥离尾部没有正文的孤立二级标题 */
  clipped = clipped.replace(TRAILING_HEADING_RE, '').trimEnd()

  return clipped || prefix
}
