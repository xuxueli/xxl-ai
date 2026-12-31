/*
 * 电脑操控 - 显示器与截图：显示器枚举、屏幕捕获、截图令牌与坐标换算。
 *   - 截图按显示器逻辑尺寸归一化到最长边上限，避免模型侧二次缩放导致落点偏移；
 *   - 默认 JPEG（质量 90）编码加速传输，异常回退 PNG；
 *   - 每次截图生成 screenshotId，坐标动作必须绑定最新截图，新截图使旧坐标失效；
 *   - 坐标空间为截图图片像素空间，由本模块按显示器逻辑尺寸等比换算全局坐标。
 *
 * @author xuxueli 2027-01-01
 */

import { desktopCapturer, screen, type Display } from 'electron'
import { t } from '@modules/common/main/i18n'
import { permissionAppName, screenPermissionError } from './permissions'
import {
  COMPUTER_SCREENSHOT_MAX_EDGE,
  type ComputerDisplayInfo
} from '../shared'

/* 一次截图的观察上下文：坐标与截图尺寸绑定，旧截图被新截图替换后失效 */
interface ScreenshotToken {
  id: string
  displayId: string
  width: number
  height: number
}

/* 每个显示器当前有效的截图标识 */
const currentScreenshotByDisplay = new Map<string, string>()

/* 截图标识 → 观察上下文（只保留每个显示器最新一张，避免常驻内存） */
const screenshotTokens = new Map<string, ScreenshotToken>()

/* 截图标识序号 */
let screenshotSeq = 0

/* 截图编码 JPEG 质量：兼顾文字清晰度与编码 / 传输速度 */
const SCREENSHOT_JPEG_QUALITY = 90

/* 排序后的显示器列表：主屏在前，其余按位置排序，保证编号稳定 */
function listDisplays(): Display[] {
  const primaryId = screen.getPrimaryDisplay().id
  return [...screen.getAllDisplays()].sort((a, b) => {
    if (a.id === primaryId) {
      return -1
    }
    if (b.id === primaryId) {
      return 1
    }
    return a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y
  })
}

/* 显示器信息转换 */
function toDisplayInfo(display: Display, index: number): ComputerDisplayInfo {
  const label = (display as Display & { label?: string }).label
  return {
    index: index + 1,
    id: String(display.id),
    name: label?.trim() || t('computer.display.name', [String(index + 1)]),
    x: Math.round(display.bounds.x),
    y: Math.round(display.bounds.y),
    width: Math.round(display.bounds.width),
    height: Math.round(display.bounds.height),
    scaleFactor: display.scaleFactor,
    primary: display.id === screen.getPrimaryDisplay().id
  }
}

/* 按编号解析目标显示器（默认主屏） */
function resolveDisplay(index?: number): { display: Display; info: ComputerDisplayInfo } | null {
  const displays = listDisplays()
  if (displays.length === 0) {
    return null
  }
  if (index !== undefined && (!Number.isInteger(index) || index < 1 || index > displays.length)) {
    return null
  }
  const targetIndex = index === undefined ? 0 : index - 1
  return {
    display: displays[targetIndex],
    info: toDisplayInfo(displays[targetIndex], targetIndex)
  }
}

/* 按系统显示器标识查找（用于截图标识反查目标显示器） */
function findDisplayById(id: string): { display: Display; info: ComputerDisplayInfo } | null {
  const displays = listDisplays()
  const index = displays.findIndex((item) => String(item.id) === id)
  if (index < 0) {
    return null
  }
  return { display: displays[index], info: toDisplayInfo(displays[index], index) }
}

/* 截图目标尺寸：按显示器逻辑尺寸等比缩放到最长边上限 */
function captureTargetSize(display: Display): { width: number; height: number } {
  const width = Math.max(1, Math.round(display.bounds.width))
  const height = Math.max(1, Math.round(display.bounds.height))
  const scale = Math.min(1, COMPUTER_SCREENSHOT_MAX_EDGE / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

/* 截图像素坐标 → 全局逻辑屏幕坐标 */
function toGlobalPoint(
  display: Display,
  token: ScreenshotToken,
  x: number,
  y: number
): { x: number; y: number } {
  const scaleX = display.bounds.width / token.width
  const scaleY = display.bounds.height / token.height
  return {
    x: Math.round(display.bounds.x + x * scaleX),
    y: Math.round(display.bounds.y + y * scaleY)
  }
}

/* 全局逻辑屏幕坐标 → 截图像素坐标 */
function toImagePoint(
  display: Display,
  size: { width: number; height: number },
  x: number,
  y: number
): { x: number; y: number } {
  const scaleX = size.width / display.bounds.width
  const scaleY = size.height / display.bounds.height
  return {
    x: Math.round((x - display.bounds.x) * scaleX),
    y: Math.round((y - display.bounds.y) * scaleY)
  }
}

/* 校验截图坐标在截图坐标空间内 */
function assertPoint(
  token: ScreenshotToken,
  x: number,
  y: number
): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return t('computer.point.invalid')
  }
  if (x < 0 || y < 0 || x > token.width || y > token.height) {
    return t('computer.point.outOfRange', [String(token.width), String(token.height)])
  }
  return null
}

/* 使指定截图失效：从当前映射与令牌表移除 */
export function invalidateScreenshot(screenshotId: string): void {
  const token = screenshotTokens.get(screenshotId)
  if (!token) {
    return
  }
  screenshotTokens.delete(token.id)
  if (currentScreenshotByDisplay.get(token.displayId) === token.id) {
    currentScreenshotByDisplay.delete(token.displayId)
  }
}

/* 使全部截图失效：输入动作会改变界面，旧坐标不再可信 */
export function invalidateAllScreenshots(): void {
  screenshotTokens.clear()
  currentScreenshotByDisplay.clear()
}

/* 记录新截图；同一显示器旧截图立即失效 */
function registerScreenshot(displayId: string, width: number, height: number): ScreenshotToken {
  const previousId = currentScreenshotByDisplay.get(displayId)
  if (previousId) {
    screenshotTokens.delete(previousId)
  }
  screenshotSeq += 1
  const token: ScreenshotToken = {
    id: `sc_${screenshotSeq}`,
    displayId,
    width,
    height
  }
  screenshotTokens.set(token.id, token)
  currentScreenshotByDisplay.set(displayId, token.id)
  return token
}

/* 取当前有效截图上下文；无或已过期返回错误 */
function resolveScreenshot(
  screenshotId: string | undefined
): { token: ScreenshotToken; display: Display; info: ComputerDisplayInfo } | { error: string } {
  const id = screenshotId?.trim() ?? ''
  if (!id) {
    return { error: t('computer.screenshot.required') }
  }
  const token = screenshotTokens.get(id)
  if (!token) {
    return { error: t('computer.screenshot.stale') }
  }
  const target = findDisplayById(token.displayId)
  if (!target) {
    return { error: t('computer.display.invalid') }
  }
  return { token, display: target.display, info: target.info }
}

/* 截取指定显示器：返回图片或可读错误 */
async function captureDisplay(
  display: Display
): Promise<{ image: Electron.NativeImage } | { error: string }> {
  const permission = screenPermissionError()
  if (permission) {
    return { error: permission }
  }
  const target = captureTargetSize(display)
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: target.width, height: target.height },
      fetchWindowIcons: false
    })
    const allDisplays = listDisplays()
    const source =
      sources.find((item) => item.display_id && item.display_id === String(display.id)) ??
      (sources.length === 1 ? sources[0] : undefined) ??
      sources[allDisplays.findIndex((item) => item.id === display.id)]
    if (!source) {
      return { error: t('computer.display.sourceMissing') }
    }
    const image = source.thumbnail
    const size = image.getSize()
    if (image.isEmpty() || size.width <= 0 || size.height <= 0) {
      return { error: t('computer.screenshot.empty', [permissionAppName()]) }
    }
    return { image }
  } catch (error) {
    return { error: (error as Error).message || t('computer.screenshot.failed') }
  }
}

/* 显示器列表 */
export function listDisplayInfos(): ComputerDisplayInfo[] {
  return listDisplays().map((display, index) => toDisplayInfo(display, index))
}

/* 校验显示器编号是否有效 */
export function isValidDisplayIndex(index?: number): boolean {
  return resolveDisplay(index) !== null
}

/* 截取屏幕并登记新的 screenshotId */
export async function captureScreenshot(
  displayIndex?: number
):
  Promise<
    | {
        ok: true
        display: ComputerDisplayInfo
        screenshotId: string
        width: number
        height: number
        imageDataUrl: string
      }
    | { ok: false; error: string }
  > {
  const target = resolveDisplay(displayIndex)
  if (!target) {
    return { ok: false, error: t('computer.display.invalid') }
  }
  const captured = await captureDisplay(target.display)
  if ('error' in captured) {
    return { ok: false, error: captured.error }
  }
  const size = captured.image.getSize()
  const token = registerScreenshot(String(target.display.id), size.width, size.height)
  /* JPEG 编码远快于 PNG 且体积更小；异常时回退 PNG 保证可用 */
  const jpeg = captured.image.toJPEG(SCREENSHOT_JPEG_QUALITY)
  const imageDataUrl =
    jpeg.length > 0
      ? `data:image/jpeg;base64,${jpeg.toString('base64')}`
      : `data:image/png;base64,${captured.image.toPNG().toString('base64')}`
  return {
    ok: true,
    display: target.info,
    screenshotId: token.id,
    width: token.width,
    height: token.height,
    imageDataUrl
  }
}

/* 解析截图上下文（用于不涉及坐标的滚动动作） */
export function resolveScreenshotContext(
  screenshotId: string | undefined
): { screenshotId: string; display: ComputerDisplayInfo } | { error: string } {
  const target = resolveScreenshot(screenshotId)
  if ('error' in target) {
    return { error: target.error }
  }
  return { screenshotId: target.token.id, display: target.info }
}

/* 校验截图坐标并换算为全局逻辑坐标 */
export function resolveScreenshotPoint(
  screenshotId: string | undefined,
  x: number,
  y: number
):
  | { screenshotId: string; display: ComputerDisplayInfo; globalX: number; globalY: number }
  | { error: string } {
  const target = resolveScreenshot(screenshotId)
  if ('error' in target) {
    return { error: target.error }
  }
  const pointError = assertPoint(target.token, x, y)
  if (pointError) {
    return { error: pointError }
  }
  const global = toGlobalPoint(target.display, target.token, x, y)
  return {
    screenshotId: target.token.id,
    display: target.info,
    globalX: global.x,
    globalY: global.y
  }
}

/* 将全局坐标换算到指定显示器的截图坐标空间（读取光标位置用） */
export function describeCursorOnDisplay(
  displayIndex: number | undefined,
  position: { x: number; y: number }
): { display: ComputerDisplayInfo; x: number; y: number } | null {
  const target = resolveDisplay(displayIndex)
  if (!target) {
    return null
  }
  const currentId = currentScreenshotByDisplay.get(String(target.display.id))
  const current = currentId ? screenshotTokens.get(currentId) : undefined
  const size = current
    ? { width: current.width, height: current.height }
    : captureTargetSize(target.display)
  return {
    display: target.info,
    ...toImagePoint(target.display, size, position.x, position.y)
  }
}

/* 按全局坐标定位光标所在显示器与截图坐标（动作后回报光标位置用） */
export function locateCursorByPosition(position: {
  x: number
  y: number
}): { display: ComputerDisplayInfo; x: number; y: number } | null {
  const nearest = screen.getDisplayNearestPoint({
    x: Math.round(position.x),
    y: Math.round(position.y)
  })
  const displays = listDisplays()
  const index = displays.findIndex((item) => item.id === nearest.id)
  const display = index >= 0 ? displays[index] : nearest
  const token = screenshotTokens.get(currentScreenshotByDisplay.get(String(display.id)) ?? '')
  const size = token
    ? { width: token.width, height: token.height }
    : captureTargetSize(display)
  return {
    display: toDisplayInfo(display, Math.max(0, index)),
    ...toImagePoint(display, size, position.x, position.y)
  }
}
