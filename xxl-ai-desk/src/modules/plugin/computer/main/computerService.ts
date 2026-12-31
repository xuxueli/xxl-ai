/*
 * 电脑操控 - 主进程动作编排：校验权限与参数、调用截图 / 输入能力并组装结果。
 *   - 显示器与坐标换算在 displayService，键鼠输入模拟在 inputService，权限校验在 permissions；
 *   - 操作浮层生命周期由 performTrackedComputerAction 统一托管（展示在 overlayService）；
 *   - 截图与输入动作统一捕获异常并转为可读错误结果，避免跨进程异常丢失；
 *   - 每个动作只做一个操作，坐标动作必须绑定最新截图并在动作后失效。
 *
 * @author xuxueli 2026-12-31
 */

import { t } from '@modules/common/main/i18n'
import { accessibilityPermissionError } from './permissions'
import {
  captureScreenshot,
  describeCursorOnDisplay,
  invalidateAllScreenshots,
  invalidateScreenshot,
  isValidDisplayIndex,
  listDisplayInfos,
  locateCursorByPosition,
  resolveScreenshotContext,
  resolveScreenshotPoint
} from './displayService'
import {
  clickMouse,
  dragMouse,
  ensureInputEngine,
  getCursorPosition,
  moveMouse,
  pressKeyChord,
  scrollMouse,
  typeText
} from './inputService'
import { beginComputerAction, endComputerAction } from './overlayService'
import { COMPUTER_BATCH_MAX_STEPS } from '../shared'
import type { ComputerAction, ComputerResult } from '../shared'

/* 光标所在显示器与截图坐标（读取失败时不阻断主操作结果） */
async function cursorResultField(): Promise<{
  display?: ComputerResult['display']
  cursor?: ComputerResult['cursor']
}> {
  const position = await getCursorPosition()
  if (!position) {
    return {}
  }
  const located = locateCursorByPosition(position)
  if (!located) {
    return {}
  }
  return { display: located.display, cursor: { x: located.x, y: located.y } }
}

/* 执行桌面动作并托管操作浮层生命周期：开始展示、单步结束延迟收起 */
export async function performTrackedComputerAction(
  sessionId: number,
  action: ComputerAction
): Promise<ComputerResult> {
  beginComputerAction(sessionId, action.type)
  try {
    return await performComputerAction(action)
  } finally {
    endComputerAction(sessionId)
  }
}

/* 批量动作步骤间隔（毫秒） */
const BATCH_STEP_GAP_MS = 20

/* 批量允许的步骤类型 */
const BATCH_STEP_TYPES = new Set(['move', 'click', 'drag', 'scroll', 'type', 'key', 'wait'])

/* 普通等待（批量步骤间隔与批量内 wait 用） */
function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* 执行桌面动作：异常统一转为可读错误结果 */
export async function performComputerAction(action: ComputerAction): Promise<ComputerResult> {
  try {
    return await performComputerActionInternal(action, false)
  } catch (error) {
    return {
      ok: false,
      error: t('computer.action.failed', [(error as Error).message || String(error)])
    }
  }
}

/* 执行单步 / 批量动作：preserveScreenshot 为 true 时批量内暂不使截图失效 */
async function performComputerActionInternal(
  action: ComputerAction,
  preserveScreenshot: boolean
): Promise<ComputerResult> {
    /* 批量内等待 */
    if (action.type === 'wait') {
      const ms = Math.min(Math.max(Math.round(action.durationMs), 50), 10000)
      await waitMs(ms)
      return { ok: true, summary: t('computer.action.waited', [String(ms)]) }
    }

    /* 批量动作：共用同一 screenshot_id 顺序执行，全部步骤结束后统一使截图失效 */
    if (action.type === 'batch') {
      const steps = Array.isArray(action.steps) ? action.steps : []
      if (steps.length === 0 || steps.length > COMPUTER_BATCH_MAX_STEPS) {
        return {
          ok: false,
          error: t('computer.batch.invalidSteps', [String(COMPUTER_BATCH_MAX_STEPS)])
        }
      }
      const summaries: string[] = []
      let lastDisplay: ComputerResult['display']
      for (let index = 0; index < steps.length; index += 1) {
        const step = steps[index]
        if (!BATCH_STEP_TYPES.has(step.type)) {
          return {
            ok: false,
            error: t('computer.batch.stepFailed', [
              String(index + 1),
              t('computer.action.unsupported', [step.type])
            ])
          }
        }
        let result: ComputerResult
        try {
          result = await performComputerActionInternal(step, true)
        } catch (error) {
          result = {
            ok: false,
            error: t('computer.action.failed', [(error as Error).message || String(error)])
          }
        }
        if (!result.ok) {
          invalidateAllScreenshots()
          return {
            ok: false,
            error: t('computer.batch.stepFailed', [
              String(index + 1),
              result.error || t('computer.action.failed', [String(step.type)])
            ])
          }
        }
        summaries.push(result.summary || t('computer.action.done'))
        if (result.display) {
          lastDisplay = result.display
        }
        if (index < steps.length - 1) {
          await waitMs(BATCH_STEP_GAP_MS)
        }
      }
      invalidateAllScreenshots()
      return { ok: true, display: lastDisplay, summary: summaries.join('\n') }
    }

    /* 显示器枚举 */
    if (action.type === 'displays') {
      const displays = listDisplayInfos()
      return {
        ok: true,
        displays,
        summary: t('computer.display.listTitle', [String(displays.length)])
      }
    }

    /* 截图：生成新的 screenshotId，并使该显示器旧坐标失效 */
    if (action.type === 'screenshot') {
      const captured = await captureScreenshot(action.display)
      if (!captured.ok) {
        return { ok: false, error: captured.error }
      }
      return {
        ok: true,
        display: captured.display,
        screenshotId: captured.screenshotId,
        image: captured.imageDataUrl,
        imageWidth: captured.width,
        imageHeight: captured.height,
        summary: t('computer.screenshot.done', [
          String(captured.width),
          String(captured.height)
        ])
      }
    }

    /* 光标位置：按当前显示器截图坐标空间返回 */
    if (action.type === 'cursor') {
      if (!isValidDisplayIndex(action.display)) {
        return { ok: false, error: t('computer.display.invalid') }
      }
      if (!(await ensureInputEngine())) {
        return { ok: false, error: t('computer.action.nativeUnavailable') }
      }
      const permission = accessibilityPermissionError()
      if (permission) {
        return { ok: false, error: permission }
      }
      const position = await getCursorPosition()
      if (!position) {
        return { ok: false, error: t('computer.action.nativeUnavailable') }
      }
      const described = describeCursorOnDisplay(action.display, position)
      if (!described) {
        return { ok: false, error: t('computer.display.invalid') }
      }
      return {
        ok: true,
        display: described.display,
        cursor: { x: described.x, y: described.y },
        summary: t('computer.cursor.read', [String(described.x), String(described.y)])
      }
    }

    /* 以下均为输入模拟动作：需原生模块与辅助功能权限 */
    if (!(await ensureInputEngine())) {
      return { ok: false, error: t('computer.action.nativeUnavailable') }
    }
    const permission = accessibilityPermissionError()
    if (permission) {
      return { ok: false, error: permission }
    }

    switch (action.type) {
      case 'move': {
        const target = resolveScreenshotPoint(action.screenshotId, action.x, action.y)
        if ('error' in target) {
          return { ok: false, error: target.error }
        }
        if (!(await moveMouse(target.globalX, target.globalY))) {
          return { ok: false, error: t('computer.action.nativeUnavailable') }
        }
        if (!preserveScreenshot) {
          invalidateScreenshot(target.screenshotId)
        }
        return {
          ok: true,
          display: target.display,
          summary: t('computer.action.moved', [String(action.x), String(action.y)])
        }
      }
      case 'click': {
        const target = resolveScreenshotPoint(action.screenshotId, action.x, action.y)
        if ('error' in target) {
          return { ok: false, error: target.error }
        }
        const count = Math.min(Math.max(Math.floor(action.count ?? 1), 1), 3)
        const clicked = await clickMouse(
          target.globalX,
          target.globalY,
          action.button ?? 'left',
          count,
          action.modifiers ?? []
        )
        if (!clicked) {
          return { ok: false, error: t('computer.action.nativeUnavailable') }
        }
        if (!preserveScreenshot) {
          invalidateScreenshot(target.screenshotId)
        }
        return {
          ok: true,
          display: target.display,
          summary: t('computer.action.clicked', [
            String(action.x),
            String(action.y),
            String(count)
          ])
        }
      }
      case 'drag': {
        const from = resolveScreenshotPoint(action.screenshotId, action.fromX, action.fromY)
        if ('error' in from) {
          return { ok: false, error: from.error }
        }
        const to = resolveScreenshotPoint(action.screenshotId, action.toX, action.toY)
        if ('error' in to) {
          return { ok: false, error: to.error }
        }
        const durationMs = Math.min(Math.max(action.durationMs ?? 300, 50), 3000)
        const dragged = await dragMouse(
          { x: from.globalX, y: from.globalY },
          { x: to.globalX, y: to.globalY },
          durationMs
        )
        if (!dragged) {
          return { ok: false, error: t('computer.action.nativeUnavailable') }
        }
        if (!preserveScreenshot) {
          invalidateScreenshot(from.screenshotId)
        }
        return {
          ok: true,
          display: from.display,
          summary: t('computer.action.dragged', [
            String(action.fromX),
            String(action.fromY),
            String(action.toX),
            String(action.toY)
          ])
        }
      }
      case 'scroll': {
        const hasPoint = action.x !== undefined && action.y !== undefined
        let screenshotId: string | undefined
        let displayInfo: ComputerResult['display']
        let globalPoint: { x: number; y: number } | undefined
        if (action.screenshotId || hasPoint) {
          if (hasPoint) {
            const target = resolveScreenshotPoint(
              action.screenshotId,
              action.x as number,
              action.y as number
            )
            if ('error' in target) {
              return { ok: false, error: target.error }
            }
            screenshotId = target.screenshotId
            displayInfo = target.display
            globalPoint = { x: target.globalX, y: target.globalY }
          } else {
            const target = resolveScreenshotContext(action.screenshotId)
            if ('error' in target) {
              return { ok: false, error: target.error }
            }
            screenshotId = target.screenshotId
            displayInfo = target.display
          }
        } else {
          displayInfo = (await cursorResultField())?.display
        }
        const amount = Math.min(Math.max(Math.round(action.amount), 1), 50)
        if (!(await scrollMouse(action.direction, amount, globalPoint))) {
          return { ok: false, error: t('computer.action.nativeUnavailable') }
        }
        if (!preserveScreenshot) {
          if (screenshotId) {
            invalidateScreenshot(screenshotId)
          } else {
            invalidateAllScreenshots()
          }
        }
        return {
          ok: true,
          display: displayInfo,
          summary: t('computer.action.scrolled', [action.direction, String(amount)])
        }
      }
      case 'type': {
        if (!action.text) {
          return { ok: false, error: t('computer.action.textRequired') }
        }
        if (action.text.length > 20000) {
          return { ok: false, error: t('computer.action.textTooLong') }
        }
        if (!(await typeText(action.text))) {
          return { ok: false, error: t('computer.action.nativeUnavailable') }
        }
        if (!preserveScreenshot) {
          invalidateAllScreenshots()
        }
        return {
          ok: true,
          ...(await cursorResultField()),
          summary: t('computer.action.typed', [String(action.text.length)])
        }
      }
      case 'key': {
        const result = await pressKeyChord(action.keys ?? '')
        if (result === 'unavailable') {
          return { ok: false, error: t('computer.action.nativeUnavailable') }
        }
        if (result === 'invalid') {
          return { ok: false, error: t('runtime.tool.pressKeyRequired') }
        }
        if (result === 'unsupported') {
          return { ok: false, error: t('computer.action.keyUnsupported', [action.keys]) }
        }
        if (!preserveScreenshot) {
          invalidateAllScreenshots()
        }
        return {
          ok: true,
          ...(await cursorResultField()),
          summary: t('computer.action.pressed', [action.keys])
        }
      }
      default:
        return {
          ok: false,
          error: t('computer.action.unsupported', [
            String((action as { type?: string }).type)
          ])
        }
    }
}
