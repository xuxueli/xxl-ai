/*
 * 剪贴板写入：优先 Clipboard API，失败时降级临时文本域复制。
 * @author xuxueli 2026-12-19
 */

/* 写入纯文本：成功返回 true，失败返回 false */
export async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    /* 剪贴板 API 不可用时降级为临时文本域选中复制 */
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    document.body.removeChild(textarea)
    return ok
  }
}
