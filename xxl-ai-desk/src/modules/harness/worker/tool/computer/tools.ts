/*
 * Computer Use 内置工具：观察桌面与操作桌面两个入口。
 *   - computer_read：枚举显示器、读取光标位置、截取屏幕（返回图片、screenshot_id 与坐标空间）；
 *   - computer_operate：移动光标、点击、拖拽、滚动、输入文字与按键；坐标动作必须绑定最新 screenshot_id，
 *     每次观察后只执行一个动作，动作完成后返回新的 screenshot_id 与截图，形成「观察 → 单动作 → 再观察」闭环；
 *   - 坐标统一使用截图返回图片的像素空间，由主进程按显示器逻辑尺寸等比换算。
 *
 * @author xuxueli 2026-12-31
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import {
  ALL_RESOURCE_PERMISSIONS,
  WRITE_RESOURCE_PERMISSIONS,
  describe,
  text,
  toolError,
  tr,
  type ToolContext,
  type ToolEntry
} from '../toolkit'
import type {
  ComputerAction,
  ComputerDisplayInfo,
  ComputerModifier,
  ComputerMouseButton,
  ComputerResult,
  ComputerScrollDirection
} from '@modules/plugin/computer/shared'
import { runComputerAction } from './computerBridgeClient'

/* Pi 的 Type 构建器（从动态导入模块取类型，避免静态依赖） */
type SchemaBuilder = typeof import('@earendil-works/pi-schema')

/* 显示器描述文本 */
function displayLabel(context: ToolContext, display: ComputerDisplayInfo | undefined): string {
  if (!display) {
    return ''
  }
  const primary = display.primary ? tr(context, 'computer.display.primary') : ''
  return tr(context, 'computer.display.line', [
    String(display.index),
    primary,
    String(display.width),
    String(display.height),
    String(display.scaleFactor),
    display.name
  ])
}

/* 截图文本头部：说明目标显示器、坐标空间与观察绑定标识 */
function captureHeader(context: ToolContext, result: ComputerResult): string {
  return tr(context, 'computer.screenshot.captureHeader', [
    String(result.display?.index ?? 1),
    String(result.imageWidth ?? 0),
    String(result.imageHeight ?? 0),
    result.screenshotId ?? ''
  ])
}

/* 将截图 data URL 转为模型可读图片块 */
function imageBlockOf(result: ComputerResult): { data: string; mimeType: string } | null {
  const match = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(result.image ?? '')
  if (!match) {
    return null
  }
  return { data: match[2], mimeType: match[1] }
}

/* 读取桌面：显示器枚举、光标位置、屏幕截图 */
function createComputerReadTool(Schema: SchemaBuilder, context: ToolContext): AgentTool {
  return {
    name: 'computer_read',
    label: '观察桌面',
    description: describe(
      context,
      '观察本机桌面：screenshot（默认）截取指定显示器并返回截图、screenshot_id 与图片像素尺寸（坐标以此图片像素空间为准，左上角为 0,0）；displays 列出全部显示器与编号；cursor 读取光标在当前显示器截图坐标空间中的位置。执行任何坐标操作前先调用本工具截图，后续动作必须携带本次返回的 screenshot_id。',
      'Observe the local desktop: screenshot (default) captures the selected display and returns the image, screenshot_id, and image pixel size (coordinates use this image pixel space with origin at top-left 0,0); displays lists all displays with indices; cursor reads the pointer position in the display screenshot space. Capture first before any coordinate action and pass the returned screenshot_id with each operation.'
    ),
    parameters: Schema.obj({
      action: Schema.opt(
        Schema.oneOf(['screenshot', 'displays', 'cursor'], { description: '动作，默认 screenshot' })
      ),
      display: Schema.opt(
        Schema.num({ description: '显示器编号（1 起始，来自 displays 或截图结果），默认主屏' })
      )
    }),
    executionMode: 'sequential',
    execute: async (_toolCallId, params) => {
      const { action, display } = params as {
        action?: 'screenshot' | 'displays' | 'cursor'
        display?: number
      }
      const command = action ?? 'screenshot'
      if (command === 'displays') {
        const result = await runComputerAction(context, { type: 'displays' })
        if (!result.ok) {
          return toolError(result.error || tr(context, 'computer.display.listFailed'))
        }
        const lines = (result.displays ?? []).map((item) => displayLabel(context, item))
        return text(
          `${tr(context, 'computer.display.listTitle', [String(lines.length)])}\n${lines.join('\n') || tr(context, 'runtime.tool.none')}`,
          { displays: result.displays?.length ?? 0 }
        )
      }
      if (command === 'cursor') {
        const result = await runComputerAction(context, { type: 'cursor', display })
        if (!result.ok || !result.cursor) {
          return toolError(result.error || tr(context, 'computer.cursor.failed'))
        }
        return text(
          `${displayLabel(context, result.display)}\n${tr(context, 'computer.cursor.read', [String(result.cursor.x), String(result.cursor.y)])}`,
          { display: result.display?.index ?? 1, x: result.cursor.x, y: result.cursor.y }
        )
      }
      if (command !== 'screenshot') {
        return toolError(tr(context, 'runtime.tool.unsupportedAction', [String(command)]))
      }
      const result = await runComputerAction(context, { type: 'screenshot', display })
      if (!result.ok || !result.image || !result.screenshotId) {
        return toolError(result.error || tr(context, 'computer.screenshot.failed'))
      }
      const block = imageBlockOf(result)
      if (!block) {
        return toolError(tr(context, 'computer.screenshot.invalid'))
      }
      return {
        content: [
          {
            type: 'text' as const,
            text: `${displayLabel(context, result.display)}\n${captureHeader(context, result)}\n${tr(context, 'computer.screenshot.hint')}`
          },
          { type: 'image' as const, data: block.data, mimeType: block.mimeType }
        ],
        details: {
          display: result.display?.index ?? 1,
          screenshotId: result.screenshotId,
          imageWidth: result.imageWidth ?? 0,
          imageHeight: result.imageHeight ?? 0,
          displayWidth: result.display?.width ?? 0,
          displayHeight: result.display?.height ?? 0
        }
      }
    }
  }
}

/* 可中断等待（毫秒） */
function waitWithAbort(ms: number, signal: AbortSignal | undefined, message: string): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve()
  }
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
  if (signal.aborted) {
    return Promise.reject(new Error(message))
  }
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new Error(message))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/* 操作桌面入参 */
interface ComputerOperateArgs {
  action: 'move' | 'click' | 'drag' | 'scroll' | 'type' | 'key' | 'wait'
  screenshot_id?: string
  display?: number
  x?: number
  y?: number
  button?: ComputerMouseButton
  count?: number
  modifiers?: ComputerModifier[]
  from_x?: number
  from_y?: number
  to_x?: number
  to_y?: number
  duration_ms?: number
  direction?: ComputerScrollDirection
  amount?: number
  text?: string
  keys?: string
  capture?: boolean
  settle_ms?: number
}

/* 合法修饰键集合 */
const MODIFIER_VALUES: ComputerModifier[] = ['control', 'shift', 'alt', 'meta']

/* 过滤非法修饰键 */
function validModifiers(value: unknown): ComputerModifier[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter((item): item is ComputerModifier =>
    MODIFIER_VALUES.includes(item as ComputerModifier)
  )
}

/* 归一鼠标按键 */
function validButton(value: unknown): ComputerMouseButton {
  return value === 'right' || value === 'middle' ? value : 'left'
}

/* 归一滚动方向 */
function validDirection(value: unknown): ComputerScrollDirection {
  return value === 'up' || value === 'down' || value === 'left' || value === 'right'
    ? value
    : 'down'
}

/* 校验并构造非等待类桌面动作；失败返回可读错误 */
function buildOperateAction(
  context: ToolContext,
  args: ComputerOperateArgs
): { action: ComputerAction } | { error: string } {
  const action = args.action
  const screenshotId = args.screenshot_id?.trim() || undefined
  if (action === 'move' || action === 'click') {
    if (typeof args.x !== 'number' || typeof args.y !== 'number') {
      return { error: tr(context, 'computer.action.needPoint') }
    }
    if (!screenshotId) {
      return { error: tr(context, 'computer.screenshot.required') }
    }
    if (action === 'move') {
      return { action: { type: 'move', screenshotId, x: args.x, y: args.y } }
    }
    return {
      action: {
        type: 'click',
        screenshotId,
        x: args.x,
        y: args.y,
        button: validButton(args.button),
        count: Math.min(Math.max(Math.floor(args.count ?? 1), 1), 3),
        modifiers: validModifiers(args.modifiers)
      }
    }
  }
  if (action === 'drag') {
    if (
      typeof args.from_x !== 'number' ||
      typeof args.from_y !== 'number' ||
      typeof args.to_x !== 'number' ||
      typeof args.to_y !== 'number'
    ) {
      return { error: tr(context, 'computer.action.needDrag') }
    }
    if (!screenshotId) {
      return { error: tr(context, 'computer.screenshot.required') }
    }
    return {
      action: {
        type: 'drag',
        screenshotId,
        fromX: args.from_x,
        fromY: args.from_y,
        toX: args.to_x,
        toY: args.to_y,
        durationMs: args.duration_ms
      }
    }
  }
  if (action === 'scroll') {
    const hasPoint = typeof args.x === 'number' && typeof args.y === 'number'
    if (hasPoint && !screenshotId) {
      return { error: tr(context, 'computer.screenshot.required') }
    }
    return {
      action: {
        type: 'scroll',
        screenshotId,
        x: hasPoint ? args.x : undefined,
        y: hasPoint ? args.y : undefined,
        direction: validDirection(args.direction),
        amount: args.amount ?? 3
      }
    }
  }
  if (action === 'type') {
    const value = typeof args.text === 'string' ? args.text : ''
    if (!value) {
      return { error: tr(context, 'computer.action.textRequired') }
    }
    return { action: { type: 'type', text: value } }
  }
  if (action === 'key') {
    const keys = typeof args.keys === 'string' ? args.keys.trim() : ''
    if (!keys) {
      return { error: tr(context, 'runtime.tool.pressKeyRequired') }
    }
    return { action: { type: 'key', keys } }
  }
  return { error: tr(context, 'computer.action.unsupported', [String(action)]) }
}

/* 操作桌面：移动、点击、拖拽、滚动、输入、按键与等待 */
function createComputerOperateTool(Schema: SchemaBuilder, context: ToolContext): AgentTool {
  return {
    name: 'computer_operate',
    label: '操作桌面',
    description: describe(
      context,
      '操作本机桌面。坐标动作使用 computer_read 最新截图返回的图片像素坐标，并必须传入对应的 screenshot_id（旧截图在上次操作后立即失效）：move 移动光标；click 点击（button 支持 left/right/middle，count 1~3，modifiers 支持 control/shift/alt/meta）；drag 从 from_x/from_y 拖拽到 to_x/to_y；scroll 滚动（direction 与 amount 步数，带 x/y 时需 screenshot_id）；type 输入文字；key 按组合键（如 ctrl+shift+t、enter、escape、cmd+c）；wait 等待 duration_ms。每次调用只做一个动作，默认在动作稳定后返回带新 screenshot_id 的最新截图（capture=false 可关闭），下一步必须使用新 screenshot_id。',
      'Operate the local desktop. Coordinate actions use pixel coordinates from the latest computer_read screenshot and MUST pass its screenshot_id (older screenshots become stale after any action): move moves the pointer; click clicks (button left/right/middle, count 1-3, modifiers control/shift/alt/meta); drag drags from from_x/from_y to to_x/to_y; scroll scrolls (direction and amount in steps; requires screenshot_id when x/y are given); type types text; key presses a key or chord (e.g. ctrl+shift+t, enter, escape, cmd+c); wait pauses for duration_ms. Perform one action per call; a fresh screenshot with a new screenshot_id is returned after the action settles by default (disable with capture=false), and the next step must use the new screenshot_id.'
    ),
    parameters: Schema.obj({
      action: Schema.oneOf(['move', 'click', 'drag', 'scroll', 'type', 'key', 'wait'], {
        description: '动作：move / click / drag / scroll / type / key / wait'
      }),
      screenshot_id: Schema.opt(
        Schema.str({
          description: 'computer_read 最新截图返回的 screenshot_id；move / click / drag 与带 x,y 的 scroll 必填'
        })
      ),
      display: Schema.opt(
        Schema.num({ description: 'wait 后截图的目标显示器编号（默认主屏）；坐标动作由 screenshot_id 决定' })
      ),
      x: Schema.opt(Schema.num({ description: 'move / click：截图横坐标；scroll：可选的滚动前光标横坐标' })),
      y: Schema.opt(Schema.num({ description: 'move / click：截图纵坐标；scroll：可选的滚动前光标纵坐标' })),
      button: Schema.opt(
        Schema.oneOf(['left', 'right', 'middle'], { description: 'click：鼠标按键，默认 left' })
      ),
      count: Schema.opt(Schema.num({ description: 'click：点击次数 1~3，默认 1；2 为双击，3 为三击' })),
      modifiers: Schema.opt(
        Schema.arr(Schema.oneOf(['control', 'shift', 'alt', 'meta']), {
          description: 'click：修饰键列表'
        })
      ),
      from_x: Schema.opt(Schema.num({ description: 'drag：起点截图横坐标' })),
      from_y: Schema.opt(Schema.num({ description: 'drag：起点截图纵坐标' })),
      to_x: Schema.opt(Schema.num({ description: 'drag：终点截图横坐标' })),
      to_y: Schema.opt(Schema.num({ description: 'drag：终点截图纵坐标' })),
      duration_ms: Schema.opt(
        Schema.num({ description: 'drag：拖拽持续毫秒数，默认 300；wait：等待毫秒数，默认 1000' })
      ),
      direction: Schema.opt(
        Schema.oneOf(['up', 'down', 'left', 'right'], {
          description: 'scroll：滚动方向，默认 down'
        })
      ),
      amount: Schema.opt(Schema.num({ description: 'scroll：滚动步数 1~50，默认 3' })),
      text: Schema.opt(Schema.str({ description: 'type：要输入的文本' })),
      keys: Schema.opt(Schema.str({ description: 'key：按键或组合键，如 enter、ctrl+c、cmd+shift+t' })),
      capture: Schema.opt(Schema.bool({ description: '动作完成后是否返回最新截图，默认 true' })),
      settle_ms: Schema.opt(
        Schema.num({ description: '动作后截图前的等待毫秒数（等待界面响应），默认 150，范围 0~2000' })
      )
    }),
    executionMode: 'sequential',
    execute: async (_toolCallId, params, signal) => {
      const args = params as ComputerOperateArgs
      const action = args.action
      const capture = args.capture !== false
      const settleMs = Math.min(Math.max(Math.round(args.settle_ms ?? 150), 0), 2000)

      if (action === 'wait') {
        const ms = Math.min(Math.max(Math.round(args.duration_ms ?? 1000), 50), 10000)
        await waitWithAbort(ms, signal, tr(context, 'runtime.abortNote'))
        const summary = tr(context, 'computer.action.waited', [String(ms)])
        const screenshot = capture
          ? await runComputerAction(context, { type: 'screenshot', display: args.display })
          : null
        if (!capture) {
          return text(summary, { screenshot: false, screenshotUnavailable: false })
        }
        if (!screenshot?.ok) {
          return toolError(
            tr(context, 'computer.action.waitedNoShot', [
              String(ms),
              screenshot?.error || tr(context, 'computer.screenshot.failed')
            ])
          )
        }
        return buildOperateResult(context, summary, screenshot)
      }

      const built = buildOperateAction(context, args)
      if ('error' in built) {
        return toolError(built.error)
      }
      const desktopAction = built.action

      const result = await runComputerAction(context, desktopAction)
      if (!result.ok) {
        return toolError(
          result.error || tr(context, 'computer.action.failed', [String(action)])
        )
      }
      const summary = result.summary || tr(context, 'computer.action.done')
      if (!capture) {
        return text(summary, { screenshot: false, screenshotUnavailable: false })
      }
      await waitWithAbort(settleMs, signal, tr(context, 'runtime.abortNote'))
      const screenshot = await runComputerAction(context, {
        type: 'screenshot',
        display: result.display?.index
      })
      if (!screenshot.ok) {
        return text(
          `${summary}\n${tr(context, 'computer.screenshot.afterFailed', [
            screenshot.error || tr(context, 'computer.screenshot.failed')
          ])}`,
          { screenshot: false, screenshotUnavailable: true }
        )
      }
      return buildOperateResult(context, summary, screenshot)
    }
  }
}

/* 组装操作结果：摘要文本 + 最新截图与新的 screenshot_id */
function buildOperateResult(
  context: ToolContext,
  summary: string,
  screenshot: ComputerResult
) {
  if (!screenshot.ok || !screenshot.image || !screenshot.screenshotId) {
    return text(
      `${summary}\n${tr(context, 'computer.screenshot.failed')}${screenshot.error ? ` ${screenshot.error}` : ''}`,
      { screenshot: false }
    )
  }
  const block = imageBlockOf(screenshot)
  if (!block) {
    return text(`${summary}\n${tr(context, 'computer.screenshot.invalid')}`, {
      screenshot: false
    })
  }
  return {
    content: [
      {
        type: 'text' as const,
        text: `${summary}\n${captureHeader(context, screenshot)}\n${tr(context, 'computer.action.operateHint')}`
      },
      { type: 'image' as const, data: block.data, mimeType: block.mimeType }
    ],
    details: {
      screenshot: true,
      display: screenshot.display?.index ?? 1,
      screenshotId: screenshot.screenshotId,
      imageWidth: screenshot.imageWidth ?? 0,
      imageHeight: screenshot.imageHeight ?? 0
    }
  }
}

/* 工具定义：元信息 + 构建器（顺序即装配顺序） */
const COMPUTER_TOOL_DEFINITIONS: Array<{
  meta: ToolEntry['meta']
  create: (Schema: SchemaBuilder, context: ToolContext) => AgentTool
}> = [
  {
    meta: {
      group: 'computer',
      readOnly: true,
      resourcePermissions: ALL_RESOURCE_PERMISSIONS,
      maxOutput: 8000
    },
    create: createComputerReadTool
  },
  {
    meta: {
      group: 'computer',
      readOnly: false,
      resourcePermissions: WRITE_RESOURCE_PERMISSIONS,
      maxOutput: 12000
    },
    create: createComputerOperateTool
  }
]

/* 桌面类工具构建 */
export async function createComputerTools(context: ToolContext): Promise<ToolEntry[]> {
  const Schema = await import('@earendil-works/pi-schema')
  return COMPUTER_TOOL_DEFINITIONS.map(({ meta, create }) => ({
    meta,
    tool: create(Schema, context)
  }))
}
