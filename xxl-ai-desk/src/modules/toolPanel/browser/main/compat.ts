/*
 * 内嵌浏览器兼容处理：将 webview guest 的 User-Agent 归一为标准 Chrome，
 * 避免目标站点按 Electron 标识触发风控拦截。
 * @author xuxueli 2026-12-31
 */

import type { WebContents } from 'electron'

/* 按当前平台生成标准 Chrome UA（去除 Electron / 应用名标识） */
function buildChromeUserAgent(): string {
  const chrome = process.versions.chrome
  const platform =
    process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : process.platform === 'win32'
        ? 'Windows NT 10.0; Win64; x64'
        : 'X11; Linux x86_64'
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36`
}

/* 为 webview guest 设置兼容 UA */
export function applyWebviewCompatibility(contents: WebContents): void {
  contents.setUserAgent(buildChromeUserAgent())
}
