/*
 * 浏览器截图舞台：截图前把未参与合成的 guest 临时移入窗口。
 *   - Chromium 对视口外或 visibility:hidden 的 webview 停止合成，
 *     capturePage 会抛 UnknownVizError；
 *   - 舞台默认透明，捕获期间不遮挡界面；首帧仍失败时改为可见后重试，
 *     结束后宿主立即回原位。
 * @author xuxueli 2026-11-29
 */

import { nextTick, ref } from 'vue'
import { LAYOUT } from '@modules/common/renderer/config/layout'
import {
  browserStore,
  sleep,
  webviews,
  type WebviewElement
} from '@modules/toolPanel/browser/renderer/composables/browserState'
import type { BrowserAnchor } from '@modules/toolPanel/browser/renderer/store'

/* 当前截图舞台：宿主据此把 guest 临时移入窗口（null 表示无） */
interface CaptureStage {
  /* 正在截图的会话 */
  sessionId: string
  /* 舞台区域 */
  rect: BrowserAnchor
  /* 舞台透明度：0 不遮挡界面，1 兜底可见 */
  opacity: number
}

export const captureStage = ref<CaptureStage | null>(null)

/* 捕获次数与重试间隔：首帧提交需要时间，按帧重试 */
const CAPTURE_ATTEMPTS = 4
const CAPTURE_RETRY_MS = 120
/* 第几次起改为可见舞台：前两次透明，避免无谓闪屏 */
const VISIBLE_FROM_ATTEMPT = 2
/* 等待帧的超时：窗口不可见时 rAF 不触发，兜底避免截图动作挂起 */
const FRAME_FALLBACK_MS = 100
/* 锚点缺失时的舞台兜底区域 */
const STAGE_FALLBACK = LAYOUT.browser.captureStage

/* webview 捕获结果（与 <webview> 声明保持一致） */
type CaptureImage = Awaited<ReturnType<WebviewElement['capturePage']>>

/* 等待下一帧：窗口不可见时 rAF 不触发，超时兜底避免截图动作挂起 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, FRAME_FALLBACK_MS)
    requestAnimationFrame(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

/* guest 是否已参与合成：非隐藏、非零面积且落在窗口视口内 */
function guestPainted(tabId: string): boolean {
  const view = webviews.get(tabId)
  if (!view) {
    return false
  }
  const style = window.getComputedStyle(view)
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false
  }
  const rect = view.getBoundingClientRect()
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.right > 0 &&
    rect.bottom > 0 &&
    rect.left < window.innerWidth &&
    rect.top < window.innerHeight
  )
}

/* 舞台区域：优先沿用浏览器面板锚点，并夹取到窗口内 */
function stageRect(): BrowserAnchor {
  const anchor = browserStore().anchor
  const left = Math.min(
    Math.max(Math.round(anchor?.left ?? STAGE_FALLBACK.left), 0),
    Math.max(0, window.innerWidth - 1)
  )
  const top = Math.min(
    Math.max(Math.round(anchor?.top ?? STAGE_FALLBACK.top), 0),
    Math.max(0, window.innerHeight - 1)
  )
  return {
    top,
    left,
    width: Math.max(
      1,
      Math.min(Math.round(anchor?.width ?? STAGE_FALLBACK.width), window.innerWidth - left)
    ),
    height: Math.max(
      1,
      Math.min(Math.round(anchor?.height ?? STAGE_FALLBACK.height), window.innerHeight - top)
    )
  }
}

/* 按帧重试捕获：prepare 在每次尝试前准备舞台 */
async function captureWithRetry(
  view: WebviewElement,
  prepare?: (attempt: number) => Promise<void>
): Promise<CaptureImage> {
  let lastError: unknown
  for (let attempt = 0; attempt < CAPTURE_ATTEMPTS; attempt += 1) {
    if (prepare) {
      await prepare(attempt)
    }
    try {
      return await view.capturePage()
    } catch (error) {
      lastError = error
      if (attempt < CAPTURE_ATTEMPTS - 1) {
        await sleep(CAPTURE_RETRY_MS)
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

/* 截图：guest 未参与合成时先上台，出帧后捕获并还原宿主位置 */
export async function capturePageOf(
  sessionId: string,
  tabId: string,
  view: WebviewElement
): Promise<CaptureImage> {
  if (guestPainted(tabId)) {
    return captureWithRetry(view)
  }
  const rect = stageRect()
  try {
    return await captureWithRetry(view, async (attempt) => {
      captureStage.value = {
        sessionId,
        rect,
        opacity: attempt < VISIBLE_FROM_ATTEMPT ? 0 : 1
      }
      await nextTick()
      await nextFrame()
    })
  } finally {
    captureStage.value = null
  }
}
