/*
 * 浏览器文件上传（主进程侧）：经 CDP 为页面 file 输入框设置本地文件。
 *   - 渲染层只传 webContentsId、元素定位与工作区文件路径，路径校验在工具侧完成；
 *   - 调试器仅在本次上传期间临时 attach，结束即 detach，避免占用 DevTools。
 */

import { webContents } from 'electron'
import { t } from '@modules/common/main/i18n'
import type { BrowserUploadResult } from '../shared'

/* 在页面内解析目标文件输入框：ref 优先，selector 走 Shadow DOM 与同源 iframe 遍历 */
function buildResolveExpression(ref: string | undefined, selector: string | undefined): string {
  const refValue = JSON.stringify(ref ?? '')
  const selectorValue = JSON.stringify(selector ?? '')
  return `(() => {
    const ref = ${refValue};
    const selector = ${selectorValue};
    const isFileInput = (el) => Boolean(el && el.tagName === 'INPUT' && String(el.type).toLowerCase() === 'file');
    if (ref) {
      const store = window.__deskAgentSnapshot;
      const el = store && store.refs ? store.refs.get(ref) : null;
      return el && el.isConnected !== false && isFileInput(el) ? el : null;
    }
    if (!selector) return null;
    const roots = (root, out = []) => {
      if (!root || out.includes(root)) return out;
      out.push(root);
      let nodes = [];
      try { nodes = Array.from(root.querySelectorAll('*')); } catch { nodes = []; }
      for (const node of nodes) {
        if (node.shadowRoot) roots(node.shadowRoot, out);
        if (node.tagName === 'IFRAME' || node.tagName === 'FRAME') {
          try {
            if (node.contentDocument) roots(node.contentDocument, out);
          } catch {}
        }
      }
      return out;
    };
    for (const root of roots(document)) {
      try {
        const el = root.querySelector(selector);
        if (isFileInput(el)) return el;
      } catch {}
    }
    return null;
  })()`
}

/* 给指定 webview 的 file 输入框设置本地文件 */
export async function uploadBrowserFiles(
  webContentsId: number,
  ref: string | undefined,
  selector: string | undefined,
  files: string[]
): Promise<BrowserUploadResult> {
  if (!ref && !selector) {
    return { ok: false, error: t('runtime.tool.uploadNeedTarget') }
  }
  if (!Array.isArray(files) || files.length === 0) {
    return { ok: false, error: t('runtime.tool.uploadFilesEmpty') }
  }
  const contents = webContents.fromId(webContentsId)
  if (!contents) {
    return { ok: false, error: t('runtime.tool.uploadTargetMissing') }
  }
  const dbg = contents.debugger
  const attachedHere = !dbg.isAttached()
  try {
    if (attachedHere) {
      dbg.attach('1.3')
    }
    await dbg.sendCommand('Runtime.enable').catch(() => undefined)
    const evaluated = (await dbg.sendCommand('Runtime.evaluate', {
      expression: buildResolveExpression(ref, selector),
      objectGroup: 'desk-upload',
      returnByValue: false
    })) as { result?: { objectId?: string } }
    const objectId = evaluated.result?.objectId
    if (!objectId) {
      return { ok: false, error: t('runtime.tool.uploadNotFileInput') }
    }
    await dbg
      .sendCommand('DOM.setFileInputFiles', { files, objectId })
      .catch(() =>
        dbg.sendCommand('DOM.enable').then(() =>
          dbg.sendCommand('DOM.setFileInputFiles', { files, objectId })
        )
      )
    await dbg.sendCommand('Runtime.releaseObjectGroup', { objectGroup: 'desk-upload' }).catch(() => undefined)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: t('runtime.tool.uploadFailedDetail', [(error as Error).message]) }
  } finally {
    if (attachedHere && dbg.isAttached()) {
      dbg.detach()
    }
  }
}
