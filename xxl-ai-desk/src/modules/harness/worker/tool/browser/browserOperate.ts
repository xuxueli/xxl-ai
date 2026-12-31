/*
 * 浏览器交互类工具：点击、填写、键盘、悬停、拖拽、滚动、上传与原生对话框。
 *   - 统一经动作桥转发渲染层执行，交互元素优先使用 browser_read 的 snapshot 返回的 ref；
 *   - 所有交互动作合并到 browser_operate 工具，通过 action 区分。
 *
 * @author xuxueli 2026-12-19
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import { promises as fs } from 'fs'
import type { BrowserModifier, BrowserTarget } from '@modules/toolPanel/browser/shared'
import { createGuard, describe, text, toolError, tr, type ToolContext } from '../toolkit'
import { actionResultText, pageHeader } from './browserFormat'
import { runBrowserAction } from './browserBridgeClient'

import type * as SchemaModule from '@earendil-works/pi-schema'

/* pi-schema 构建器子集（由调用方注入，避免静态依赖） */
export type BrowserSchemaBuilder = Pick<
  typeof SchemaModule,
  'obj' | 'str' | 'opt' | 'num' | 'bool' | 'oneOf' | 'arr'
>

/* 修饰键 schema：键盘 / 鼠标组合键共用 */
function modifiersSchema(Schema: BrowserSchemaBuilder) {
  return Schema.opt(
    Schema.arr(Schema.oneOf(['control', 'shift', 'alt', 'meta']), {
      description: '修饰键：control / shift / alt / meta'
    })
  )
}

/* 操作网页：所有改变页面状态或触发交互副作用的动作统一入口 */
export function createBrowserOperateTool(
  Schema: BrowserSchemaBuilder,
  context: ToolContext
): AgentTool {
  const guard = createGuard(context)
  return {
    name: 'browser_operate',
    label: '操作网页',
    description: describe(
      context,
      '操作当前页面：click 点击元素或坐标；fill 批量填写表单；type 输入文本；press 发送按键；hover 悬停；drag 拖拽；scroll 滚动；upload 上传文件；dialog 处理原生对话框；元素优先用 snapshot 返回的 ref',
      'Interact with the current page: click an element or coordinate; fill forms in bulk; type text; press keys; hover; drag; scroll; upload files; handle native dialogs; prefer refs from snapshot for elements'
    ),
    parameters: Schema.obj({
      action: Schema.oneOf(
        ['click', 'fill', 'type', 'press', 'hover', 'drag', 'scroll', 'upload', 'dialog'],
        { description: '动作：click / fill / type / press / hover / drag / scroll / upload / dialog' }
      ),
      ref: Schema.opt(Schema.str({ description: 'browser_read 的 snapshot 返回的元素 ref，如 e12' })),
      selector: Schema.opt(Schema.str({ description: 'CSS 选择器（ref 缺失时使用）' })),
      x: Schema.opt(Schema.num({ description: '视口横坐标（像素，相对内容区左上角）' })),
      y: Schema.opt(Schema.num({ description: '视口纵坐标（像素，相对内容区左上角）' })),
      button: Schema.opt(Schema.oneOf(['left', 'right'], { description: 'click：鼠标按键，默认 left' })),
      click_count: Schema.opt(Schema.num({ description: 'click：点击次数，默认 1，最多 3' })),
      modifiers: modifiersSchema(Schema),
      fields: Schema.opt(
        Schema.arr(
          Schema.obj({
            ref: Schema.opt(Schema.str({ description: '元素 ref' })),
            selector: Schema.opt(Schema.str({ description: 'CSS 选择器（ref 缺失时使用）' })),
            value: Schema.opt(Schema.str({ description: '输入值或下拉选项值' })),
            checked: Schema.opt(Schema.bool({ description: '复选框 / 单选框目标状态' }))
          }),
          { description: 'fill：待填写字段列表' }
        )
      ),
      submit: Schema.opt(Schema.bool({ description: 'fill：填写后提交所属表单，默认 false' })),
      text: Schema.opt(Schema.str({ description: 'type：输入文本；\\n 表示回车' })),
      key: Schema.opt(Schema.str({ description: 'press：单键名，如 Enter / Tab / Escape / ArrowDown' })),
      clear: Schema.opt(Schema.bool({ description: 'type：输入文本前清空原内容' })),
      delay_ms: Schema.opt(Schema.num({ description: 'type：字符间隔毫秒，默认 20，最多 200' })),
      from_ref: Schema.opt(Schema.str({ description: 'drag：起点元素 ref' })),
      from_selector: Schema.opt(Schema.str({ description: 'drag：起点 CSS 选择器' })),
      from_x: Schema.opt(Schema.num({ description: 'drag：起点横坐标（像素）' })),
      from_y: Schema.opt(Schema.num({ description: 'drag：起点纵坐标（像素）' })),
      to_ref: Schema.opt(Schema.str({ description: 'drag：终点元素 ref' })),
      to_selector: Schema.opt(Schema.str({ description: 'drag：终点 CSS 选择器' })),
      to_x: Schema.opt(Schema.num({ description: 'drag：终点横坐标（像素）' })),
      to_y: Schema.opt(Schema.num({ description: 'drag：终点纵坐标（像素）' })),
      direction: Schema.opt(
        Schema.oneOf(['up', 'down', 'top', 'bottom'], { description: 'scroll：滚动方向' })
      ),
      amount: Schema.opt(Schema.num({ description: 'scroll：滚动像素，默认 0.8 倍视口高度' })),
      files: Schema.opt(
        Schema.arr(Schema.str({ description: '本地文件路径（相对项目目录或绝对路径）' }), {
          description: 'upload：待上传文件路径列表'
        })
      ),
      dialog_action: Schema.opt(
        Schema.oneOf(['list', 'accept', 'dismiss'], {
          description: 'dialog：操作，默认 list'
        })
      ),
      prompt_text: Schema.opt(Schema.str({ description: 'dialog：prompt 确认时返回的文本' }))
    }),
    /* 交互可能触发导航或页面变化：串行执行，避免与其它页面动作并发 */
    executionMode: 'sequential',
    execute: async (_toolCallId, params) => {
      const {
        action,
        ref,
        selector,
        x,
        y,
        button,
        click_count,
        modifiers,
        fields,
        submit,
        text: content,
        key,
        clear,
        delay_ms,
        from_ref,
        from_selector,
        from_x,
        from_y,
        to_ref,
        to_selector,
        to_x,
        to_y,
        direction,
        amount,
        files,
        dialog_action,
        prompt_text
      } = params as {
        action:
          | 'click'
          | 'fill'
          | 'type'
          | 'press'
          | 'hover'
          | 'drag'
          | 'scroll'
          | 'upload'
          | 'dialog'
        ref?: string
        selector?: string
        x?: number
        y?: number
        button?: 'left' | 'right'
        click_count?: number
        modifiers?: BrowserModifier[]
        fields?: Array<{ ref?: string; selector?: string; value?: string; checked?: boolean }>
        submit?: boolean
        text?: string
        key?: string
        clear?: boolean
        delay_ms?: number
        from_ref?: string
        from_selector?: string
        from_x?: number
        from_y?: number
        to_ref?: string
        to_selector?: string
        to_x?: number
        to_y?: number
        direction?: 'up' | 'down' | 'top' | 'bottom'
        amount?: number
        files?: string[]
        dialog_action?: 'list' | 'accept' | 'dismiss'
        prompt_text?: string
      }

      if (action === 'fill') {
        if (!fields || fields.length === 0) {
          return toolError(tr(context, 'runtime.tool.fillFieldsEmpty'))
        }
        const result = await runBrowserAction(context, {
          type: 'fill',
          fields,
          submit: submit === true
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.fillFailed'))
        }
        const missing =
          result.missing && result.missing.length > 0
            ? `\n${tr(context, 'runtime.tool.fillMissing', [result.missing.join('、')])}`
            : ''
        return text(
          actionResultText(
            result,
            context,
            `${result.summary || tr(context, 'runtime.tool.fillSummary', [result.filled ?? 0])}${missing}`
          ),
          {
            url: result.url ?? '',
            title: result.title ?? '',
            filled: result.filled ?? 0,
            missing: result.missing ?? []
          }
        )
      }

      if (action === 'type') {
        if (typeof content !== 'string' || content.length === 0) {
          return toolError(tr(context, 'runtime.tool.typeTextRequired'))
        }
        const result = await runBrowserAction(context, {
          type: 'type',
          text: content,
          ref: ref?.trim() || undefined,
          selector: selector?.trim() || undefined,
          clear: clear === true,
          delayMs: delay_ms
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.typeFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.typed', [result.typed ?? 0])),
          { url: result.url ?? '', title: result.title ?? '', typed: result.typed ?? 0 }
        )
      }

      if (action === 'press') {
        const normalizedKey = key?.trim() ?? ''
        if (!normalizedKey) {
          return toolError(tr(context, 'runtime.tool.pressKeyRequired'))
        }
        const result = await runBrowserAction(context, {
          type: 'press',
          key: normalizedKey,
          ref: ref?.trim() || undefined,
          selector: selector?.trim() || undefined,
          modifiers
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.pressFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.pressed', [normalizedKey])),
          { url: result.url ?? '', title: result.title ?? '', key: normalizedKey, modifiers: modifiers ?? [] }
        )
      }

      if (action === 'hover') {
        const hasTarget = Boolean(ref?.trim() || selector?.trim())
        const hasPoint = Number.isFinite(x) && Number.isFinite(y)
        if (!hasTarget && !hasPoint) {
          return toolError(tr(context, 'runtime.tool.moveNeedPoint'))
        }
        /* ref / selector 优先，仅在未提供元素定位时才使用坐标 */
        const byPoint = !hasTarget && hasPoint
        const result = await runBrowserAction(context, {
          type: 'move',
          ref: byPoint ? undefined : ref?.trim() || undefined,
          selector: byPoint ? undefined : selector?.trim() || undefined,
          x: byPoint ? Number(x) : undefined,
          y: byPoint ? Number(y) : undefined
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.moveFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.moved', [Number(x ?? 0), Number(y ?? 0)])),
          { url: result.url ?? '', title: result.title ?? '' }
        )
      }

      if (action === 'drag') {
        const fromHasTarget = Boolean(from_ref?.trim() || from_selector?.trim())
        const toHasTarget = Boolean(to_ref?.trim() || to_selector?.trim())
        const fromHasPoint = Number.isFinite(from_x) && Number.isFinite(from_y)
        const toHasPoint = Number.isFinite(to_x) && Number.isFinite(to_y)
        if ((!fromHasTarget && !fromHasPoint) || (!toHasTarget && !toHasPoint)) {
          return toolError(tr(context, 'runtime.tool.dragNeedTarget'))
        }
        /* ref / selector 优先，仅在未提供元素定位时才使用坐标 */
        const fromByPoint = !fromHasTarget && fromHasPoint
        const toByPoint = !toHasTarget && toHasPoint
        const from: BrowserTarget = fromByPoint
          ? { x: Number(from_x), y: Number(from_y) }
          : { ref: from_ref?.trim() || undefined, selector: from_selector?.trim() || undefined }
        const to: BrowserTarget = toByPoint
          ? { x: Number(to_x), y: Number(to_y) }
          : { ref: to_ref?.trim() || undefined, selector: to_selector?.trim() || undefined }
        const result = await runBrowserAction(context, { type: 'drag', from, to })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.dragFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.dragged')),
          { url: result.url ?? '', title: result.title ?? '' }
        )
      }

      if (action === 'scroll') {
        if (!ref && !selector && !direction) {
          return toolError(tr(context, 'runtime.tool.scrollNeedTarget'))
        }
        const result = await runBrowserAction(context, {
          type: 'scroll',
          ref: ref?.trim() || undefined,
          selector: selector?.trim() || undefined,
          direction,
          amount
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.scrollFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.scrolled', [direction ?? 'down'])),
          { url: result.url ?? '', title: result.title ?? '', direction: direction ?? '' }
        )
      }

      if (action === 'upload') {
        if (!ref?.trim() && !selector?.trim()) {
          return toolError(tr(context, 'runtime.tool.uploadNeedTarget'))
        }
        if (!files || files.length === 0) {
          return toolError(tr(context, 'runtime.tool.uploadFilesEmpty'))
        }
        const resolved: string[] = []
        for (const file of files) {
          const checked = await guard(file, 'read', 'browser_operate')
          if (!checked.ok) {
            return checked.result
          }
          try {
            const info = await fs.stat(checked.abs)
            if (!info.isFile()) {
              return toolError(tr(context, 'runtime.tool.uploadFileMissing', [file]))
            }
          } catch {
            return toolError(tr(context, 'runtime.tool.uploadFileMissing', [file]))
          }
          resolved.push(checked.abs)
        }
        const result = await runBrowserAction(context, {
          type: 'upload',
          ref: ref?.trim() || undefined,
          selector: selector?.trim() || undefined,
          files: resolved
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.uploadFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.uploaded', [files.length])),
          { url: result.url ?? '', title: result.title ?? '', files: files.length }
        )
      }

      if (action === 'dialog') {
        const command = dialog_action ?? 'list'
        const result = await runBrowserAction(context, {
          type: 'dialog',
          action: command,
          promptText: prompt_text
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.dialogFailed'))
        }
        const dialogs = result.dialogs ?? []
        const lines = dialogs.map(
          (entry) =>
            `- [${entry.type}] ${entry.message} → ${entry.response}${entry.value !== undefined ? ` (${entry.value})` : ''}`
        )
        const body =
          command === 'list'
            ? `${tr(context, 'runtime.tool.dialogsTitle', [lines.length])}\n${lines.join('\n') || tr(context, 'runtime.tool.dialogEmpty')}`
            : `${result.summary || ''}${dialogs.length > 0 ? `\n${tr(context, 'runtime.tool.dialogsTitle', [lines.length])}\n${lines.join('\n')}` : ''}`
        return text(`${body}\n${pageHeader(result, context)}`, {
          url: result.url ?? '',
          title: result.title ?? '',
          dialogs: dialogs.length
        })
      }

      if (action === 'click') {
        /* ref / selector 优先，仅在未提供元素定位时才使用坐标 */
        const hasTarget = Boolean(ref?.trim() || selector?.trim())
        const hasPoint = Number.isFinite(x) && Number.isFinite(y)
        if (!hasTarget && !hasPoint) {
          return toolError(tr(context, 'runtime.tool.clickNeedTarget'))
        }
        const byPoint = !hasTarget && hasPoint
        const result = await runBrowserAction(context, {
          type: 'click',
          ref: byPoint ? undefined : ref?.trim() || undefined,
          selector: byPoint ? undefined : selector?.trim() || undefined,
          x: byPoint ? Number(x) : undefined,
          y: byPoint ? Number(y) : undefined,
          button,
          clickCount: click_count,
          modifiers
        })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'runtime.tool.clickFailed'))
        }
        return text(
          actionResultText(result, context, result.summary || tr(context, 'runtime.tool.clicked')),
          { url: result.url ?? '', title: result.title ?? '' }
        )
      }

      return toolError(tr(context, 'runtime.tool.unsupportedAction', [String(action)]))
    }
  }
}
