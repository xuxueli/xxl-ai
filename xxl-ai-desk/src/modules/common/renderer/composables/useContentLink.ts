/*
 * Markdown 内容链接点击：本地文件交系统默认应用打开，外部链接交系统浏览器，禁止窗口内导航。
 *   - desk-file 协议 → 还原绝对路径后 openPath；
 *   - 仅处理 http/https/mailto；锚点（#）与其它协议保持默认行为；
 *   - 返回 true 表示已消费该点击，调用方可跳过后续处理。
 */
import { api } from '@modules/common/renderer/api'
import { fromLocalFileUrl } from '@modules/common/renderer/utils/localFileUrl'

export function onContentLinkClick(event: MouseEvent): boolean {
  const target = event.target as HTMLElement | null
  const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!anchor) {
    return false
  }
  const href = anchor.href?.trim() ?? ''
  /* 页内锚点不拦截 */
  if (!href || anchor.getAttribute('href')?.startsWith('#')) {
    return false
  }
  event.preventDefault()
  event.stopPropagation()
  const localPath = fromLocalFileUrl(href)
  if (localPath) {
    void api.shell.openPath(localPath)
    return true
  }
  if (/^(https?:|mailto:)/i.test(href)) {
    void api.shell.openExternal(href)
  }
  return true
}
