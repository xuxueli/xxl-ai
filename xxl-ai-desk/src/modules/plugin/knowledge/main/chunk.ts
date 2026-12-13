/*
 * 文本分片：段落优先 + 超长段落硬切 + 尾部 overlap（与云版一致）。
 * @author xuxueli 2026-12-13
 */

/* 超长段落按字符硬切，相邻分片保留尾部 overlap */
function splitLongBlock(block: string, size: number, overlap: number, chunks: string[]): void {
  let start = 0
  while (start < block.length) {
    const end = Math.min(start + size, block.length)
    chunks.push(block.slice(start, end))
    if (end >= block.length) {
      break
    }
    start = end - overlap
  }
}

/* 正文 → 分片列表 */
export function splitContent(content: string, chunkSize: number, chunkOverlap: number): string[] {
  if (!content) {
    return []
  }
  const size = Math.max(chunkSize, 1)
  const overlap = Math.min(Math.max(chunkOverlap, 0), size - 1)
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const chunks: string[] = []
  let current = ''

  for (const paragraph of normalized.split(/\n\s*\n/)) {
    const block = paragraph.trim()
    if (!block) {
      continue
    }
    /* 超长段落：先结束当前分片，再按字符硬切 */
    if (block.length > size) {
      if (current.length > 0) {
        chunks.push(current)
        current = ''
      }
      splitLongBlock(block, size, overlap, chunks)
      continue
    }
    /* 当前分片仍放得下：按段落合并 */
    if (current.length === 0 || current.length + 2 + block.length <= size) {
      current = current.length > 0 ? `${current}\n\n${block}` : block
      continue
    }
    /* 放不下：结束当前分片，并从上一分片尾部带入 overlap */
    const previous = current
    chunks.push(previous)
    const keep = Math.min(overlap, Math.max(0, size - block.length - 2))
    current = keep > 0 ? `${previous.slice(previous.length - keep)}\n\n${block}` : block
  }
  if (current.length > 0) {
    chunks.push(current)
  }
  return chunks
}
