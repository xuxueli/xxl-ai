/*
 * 浏览器类内置工具：页面与标签页 / 读取与观测 / 页面操作三个入口。
 *   - browser：导航、历史、标签页与等待；
 *   - browser_read：正文读取、结构快照、截图与页面诊断；
 *   - browser_interact：点击、填写、键盘、悬停、拖拽、滚动、上传与原生对话框；
 *   - 元素 ref 由 browser_read 的 snapshot 动作生成，交互优先使用 ref，避免猜测 CSS。
 *
 * @author xuxueli 2026-12-19
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import {
  ALL_RESOURCE_PERMISSIONS,
  WRITE_RESOURCE_PERMISSIONS,
  MAX_OUTPUT,
  clipToolResult,
  describe,
  text,
  toolError,
  tr,
  type ToolContext,
  type ToolEntry
} from '../toolkit'
import { BROWSER_READ_DEFAULT_CHARS, BROWSER_READ_MAX_CHARS } from '@modules/toolPanel/browser/shared'
import { runBrowserAction } from './browserBridgeClient'
import { pageHeader, snapshotText } from './browserFormat'
import { createBrowserInteractTool, type BrowserSchemaBuilder } from './browserInteract'

/* Pi 的 Type 构建器（从动态导入模块取类型，避免静态依赖） */
type SchemaBuilder = BrowserSchemaBuilder

/* 浏览器页面与导航：导航、历史、标签页与等待 */
function createBrowserTool(Schema: SchemaBuilder, context: ToolContext): AgentTool {
  return {
    name: 'browser',
    label: '浏览器页面与导航',
    description: describe(
      '管理浏览器页面、标签页与等待：默认 goto 打开 url，reload / back / forward 导航，tab_list / tab_select / tab_close 管理标签页，wait 等待 selector / text / wait_url 至少一个条件成立',
      'Manage browser pages, tabs and waits: goto (default) opens a URL, reload / back / forward navigate, tab_list / tab_select / tab_close manage tabs, wait waits until any of selector / text / wait_url matches.'
    ),
    parameters: Schema.obj({
      action: Schema.opt(
        Schema.oneOf(
          ['goto', 'reload', 'back', 'forward', 'tab_list', 'tab_select', 'tab_close', 'wait'],
          { description: '动作，默认 goto' }
        )
      ),
      url: Schema.opt(Schema.str({ description: 'goto：网址、域名或搜索关键词' })),
      new_tab: Schema.opt(Schema.bool({ description: 'goto：true 新建标签页，默认复用当前页' })),
      tab_id: Schema.opt(Schema.str({ description: 'tab_select / tab_close：标签页 ID（来自 tab_list）' })),
      selector: Schema.opt(Schema.str({ description: 'wait：等待出现的 CSS 选择器' })),
      text: Schema.opt(Schema.str({ description: 'wait：等待出现的页面文本' })),
      wait_url: Schema.opt(Schema.str({ description: 'wait：等待地址包含的字符串' })),
      timeout_ms: Schema.opt(Schema.num({ description: 'wait：超时毫秒数，默认 8000，最多 30000' }))
    }),
    /* 与会话内其它浏览器动作串行：避免打开与读取同批并行读到空白页 */
    executionMode: 'sequential',
    execute: async (_toolCallId, params) => {
      const { action, url, new_tab, tab_id, selector, text: expectedText, wait_url, timeout_ms } =
        params as {
          action?:
            | 'goto'
            | 'reload'
            | 'back'
            | 'forward'
            | 'tab_list'
            | 'tab_select'
            | 'tab_close'
            | 'wait'
          url?: string
          new_tab?: boolean
          tab_id?: string
          selector?: string
          text?: string
          wait_url?: string
          timeout_ms?: number
        }
      const command = action ?? 'goto'
      if (command === 'tab_list' || command === 'tab_select' || command === 'tab_close') {
        const result = await runBrowserAction(context, {
          type: 'tabs',
          operation: command === 'tab_list' ? 'list' : command === 'tab_select' ? 'select' : 'close',
          tabId: tab_id?.trim() || undefined
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.tabsFailed'))
        }
        const lines = (result.tabs ?? []).map(
          (tab) =>
            `- ${tab.id}${tab.active ? tr(context, 'runtime.tool.tabCurrent') : ''} ${tab.title || tr(context, 'runtime.tool.tabUntitled')} ${tab.url || ''}`
        )
        return text(
          `${tr(context, 'runtime.tool.tabsTitle', [lines.length])}\n${lines.join('\n') || tr(context, 'runtime.tool.none')}`,
          { activeTabId: result.activeTabId ?? '', tabs: result.tabs?.length ?? 0 }
        )
      }
      if (command === 'wait') {
        if (!selector && !expectedText && !wait_url) {
          return toolError(tr(context, 'runtime.tool.waitNeedCondition'))
        }
        const result = await runBrowserAction(context, {
          type: 'wait',
          selector: selector?.trim() || undefined,
          text: expectedText?.trim() || undefined,
          url: wait_url?.trim() || undefined,
          timeoutMs: timeout_ms
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.waitFailed'))
        }
        const status = result.matched
          ? tr(context, 'runtime.tool.waitMatched', [result.waitedMs ?? 0])
          : tr(context, 'runtime.tool.waitTimeout', [result.waitedMs ?? 0])
        return text(`${status}\n${pageHeader(result, context)}`, {
          matched: Boolean(result.matched),
          waitedMs: result.waitedMs ?? 0,
          url: result.url ?? ''
        })
      }
      if (command === 'reload' || command === 'back' || command === 'forward') {
        const result = await runBrowserAction(context, { type: 'history', action: command })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.navFailed'))
        }
        return text(
          `${result.summary || tr(context, 'runtime.tool.navDone')}\n${pageHeader(result, context)}`,
          { action: command, url: result.url ?? '' }
        )
      }
      if (command !== 'goto') {
        return toolError(tr(context, 'runtime.tool.unsupportedAction', [String(command)]))
      }
      const raw = url?.trim() ?? ''
      if (!raw) {
        return toolError(tr(context, 'runtime.tool.urlRequired'))
      }
      /* 仅允许网页地址：显式带其它协议（file/javascript 等）一律拒绝 */
      const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(raw)?.[1]?.toLowerCase()
      if (scheme && scheme !== 'http' && scheme !== 'https') {
        return toolError(tr(context, 'runtime.tool.protocolUnsupported', [scheme]))
      }
      const newTab = new_tab === true
      const result = await runBrowserAction(context, { type: 'navigate', url: raw, newTab })
      if (!result.ok) {
        return toolError(result.error || tr(context, 'runtime.tool.navFailed'))
      }
      return text(
        `${result.summary || tr(context, 'runtime.tool.navDone')}\n${pageHeader(result, context)}`,
        { url: result.url ?? raw, newTab, loading: Boolean(result.loading) }
      )
    }
  }
}

/* 读取与观测页面：正文、结构快照、截图与页面诊断 */
function createBrowserReadTool(Schema: SchemaBuilder, context: ToolContext): AgentTool {
  return {
    name: 'browser_read',
    label: '读取与观测页面',
    description: describe(
      `读取或观测当前标签页：read 提取标题、地址与正文（selector 限定 CSS 子树，max_chars 默认 ${BROWSER_READ_DEFAULT_CHARS}，最多 ${BROWSER_READ_MAX_CHARS}）；snapshot 列出可交互元素及稳定 ref（含同源 iframe 与开放 Shadow DOM）；screenshot 截取当前可见页面；inspect 读取控制台告警/错误与加载失败记录`,
      `Read or inspect the current tab: read extracts the title, URL and visible text (selector picks a CSS subtree, max_chars defaults to ${BROWSER_READ_DEFAULT_CHARS}, max ${BROWSER_READ_MAX_CHARS}); snapshot lists interactive elements with stable refs (including same-origin iframes and open Shadow DOM); screenshot captures the visible page; inspect returns console warnings/errors and failed loads.`
    ),
    parameters: Schema.obj({
      action: Schema.oneOf(['read', 'snapshot', 'screenshot', 'inspect'], {
        description: '动作：read / snapshot / screenshot / inspect'
      }),
      selector: Schema.opt(Schema.str({ description: 'read：CSS 选择器，缺省读取整个页面正文' })),
      max_chars: Schema.opt(
        Schema.num({
          description: `read：返回正文字符上限，默认 ${BROWSER_READ_DEFAULT_CHARS}，最多 ${BROWSER_READ_MAX_CHARS}`
        })
      ),
      max_nodes: Schema.opt(Schema.num({ description: 'snapshot：返回元素上限，默认 120，最多 300' }))
    }),
    execute: async (_toolCallId, params) => {
      const { action, selector, max_chars, max_nodes } = params as {
        action: 'read' | 'snapshot' | 'screenshot' | 'inspect'
        selector?: string
        max_chars?: number
        max_nodes?: number
      }
      if (action === 'snapshot') {
        const result = await runBrowserAction(context, { type: 'snapshot', maxNodes: max_nodes })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.snapshotFailed'))
        }
        return clipToolResult(
          text(snapshotText(result, context), {
            url: result.url ?? '',
            title: result.title ?? '',
            nodes: result.nodes?.length ?? 0,
            totalNodes: result.totalNodes ?? 0
          }),
          MAX_OUTPUT
        )
      }
      if (action === 'screenshot') {
        const result = await runBrowserAction(context, { type: 'screenshot' })
        if (!result.ok || !result.screenshot) {
          return toolError(result.error || tr(context, 'runtime.tool.screenshotFailed'))
        }
        const match = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(result.screenshot)
        if (!match) {
          return toolError(tr(context, 'runtime.tool.screenshotInvalid'))
        }
        const [, mimeType, data] = match
        return {
          content: [
            {
              type: 'text' as const,
              text: tr(context, 'runtime.tool.screenshotDone', [
                result.screenshotWidth ?? 0,
                result.screenshotHeight ?? 0
              ])
            },
            { type: 'image' as const, data, mimeType }
          ],
          details: {
            url: result.url ?? '',
            title: result.title ?? '',
            width: result.screenshotWidth ?? 0,
            height: result.screenshotHeight ?? 0
          }
        }
      }
      if (action === 'inspect') {
        const result = await runBrowserAction(context, { type: 'diagnostics' })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.inspectFailed'))
        }
        const consoleLines = (result.console ?? []).map(
          (entry) =>
            `[${entry.level}] ${entry.message}${entry.source ? ` (${entry.source}:${entry.line ?? 0})` : ''}`
        )
        const loadLines = result.failedLoads ?? []
        const sections = [
          pageHeader(result, context),
          `\n${tr(context, 'runtime.tool.consoleTitle', [consoleLines.length])}\n${consoleLines.join('\n') || tr(context, 'runtime.tool.consoleEmpty')}`,
          `\n${tr(context, 'runtime.tool.loadFailedTitle', [loadLines.length])}\n${loadLines.join('\n') || tr(context, 'runtime.tool.none')}`
        ]
        return clipToolResult(
          text(sections.join('\n'), {
            url: result.url ?? '',
            console: consoleLines.length,
            failedLoads: loadLines.length
          }),
          16000
        )
      }
      if (action === 'read') {
        const max = Math.min(
          Math.max(Math.floor(max_chars ?? BROWSER_READ_DEFAULT_CHARS), 1000),
          BROWSER_READ_MAX_CHARS
        )
        const result = await runBrowserAction(context, {
          type: 'read',
          selector: selector?.trim() || undefined,
          maxChars: max
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.readPageFailed'))
        }
        const body = result.text?.trim() || tr(context, 'runtime.tool.noBody')
        return text(
          `${pageHeader(result, context)}\n\n${body}${result.truncated ? `\n${tr(context, 'runtime.tool.truncatedTip')}` : ''}`,
          {
            url: result.url ?? '',
            title: result.title ?? '',
            chars: body.length,
            truncated: Boolean(result.truncated)
          }
        )
      }
      return toolError(tr(context, 'runtime.tool.unsupportedAction', [String(action)]))
    }
  }
}

/* 工具定义：元信息 + 构建器（顺序即装配顺序） */
const BROWSER_TOOL_DEFINITIONS: Array<{
  meta: ToolEntry['meta']
  create: (Schema: SchemaBuilder, context: ToolContext) => AgentTool
}> = [
  {
    meta: { group: 'browser', readOnly: true, resourcePermissions: ALL_RESOURCE_PERMISSIONS, maxOutput: 8000 },
    create: createBrowserTool
  },
  {
    meta: { group: 'browser', readOnly: true, resourcePermissions: ALL_RESOURCE_PERMISSIONS, maxOutput: 81000 },
    create: createBrowserReadTool
  },
  {
    meta: {
      group: 'browser',
      readOnly: false,
      resourcePermissions: WRITE_RESOURCE_PERMISSIONS,
      maxOutput: 6000
    },
    create: createBrowserInteractTool
  }
]

/* 浏览器类工具构建 */
export async function createBrowserTools(context: ToolContext): Promise<ToolEntry[]> {
  const Schema = await import('@earendil-works/pi-schema')
  return BROWSER_TOOL_DEFINITIONS.map(({ meta, create }) => ({
    meta,
    tool: create(Schema, context)
  }))
}
