/*
 * 浏览器页面活动状态与动后等待：事件 + 页面静默探测替代固定 sleep。
 *   - 加载态由 webview 事件维护，页面 DOM 静默与未完成请求由注入探针提供；
 *   - waitForSettle 在条件满足后立即返回，典型 30–100ms，超时兜底避免动画页长期等待。
 * @author xuxueli 2026-12-31
 */

import {
  buildActivityProbeScript,
  buildRuntimeInstallScript
} from '@modules/toolPanel/browser/renderer/utils/browserScripts'
import { sleep, type WebviewElement } from '@modules/toolPanel/browser/renderer/composables/browserState'

/* 单标签页活动状态 */
interface TabActivityState {
  /* 是否正在加载（did-start-loading / did-stop-loading 等事件维护） */
  loading: boolean
  /* 当前文档 DOM 已就绪（dom-ready 事件置位） */
  domReady: boolean
  /* 当前导航已提交（did-navigate / did-navigate-in-page 置位） */
  committed: boolean
  /* 导航序号：每次主文档或页内导航递增 */
  navigationSeq: number
  /* 最近一次 waitForSettle 实际耗时（毫秒，供性能计量） */
  lastSettleMs: number
}

/* 标签页 ID → 活动状态 */
const activities = new Map<string, TabActivityState>()

/* 取（或初始化）标签页活动状态 */
function activityOf(tabId: string): TabActivityState {
  let state = activities.get(tabId)
  if (!state) {
    state = { loading: false, domReady: false, committed: false, navigationSeq: 0, lastSettleMs: 0 }
    activities.set(tabId, state)
  }
  return state
}

/* 同步加载态：开始新加载时重置本次导航的提交 / DOM 就绪标记 */
export function noteTabLoading(tabId: string, loading: boolean): void {
  const state = activityOf(tabId)
  state.loading = loading
  if (loading) {
    state.domReady = false
    state.committed = false
  }
}

/* 记录一次导航提交 */
export function noteTabNavigated(tabId: string): void {
  const state = activityOf(tabId)
  state.committed = true
  state.navigationSeq += 1
}

/* 记录当前文档 DOM 已就绪 */
export function noteTabDomReady(tabId: string): void {
  activityOf(tabId).domReady = true
}

/* 当前文档是否已 DOM 就绪（允许在资源仍加载时提前操作） */
export function isTabDomReady(tabId: string): boolean {
  return activities.get(tabId)?.domReady === true
}

/* 当前导航是否已提交 */
export function isTabCommitted(tabId: string): boolean {
  return activities.get(tabId)?.committed === true
}

/* 清理标签页活动状态（关闭标签 / 宿主销毁） */
export function resetTabActivity(tabId: string): void {
  activities.delete(tabId)
}

/* 最近一次等待耗时（毫秒） */
export function lastSettleMs(tabId: string): number {
  return activities.get(tabId)?.lastSettleMs ?? 0
}

/* guest 就绪后安装页面运行时（含活动探针 / 对话框拦截 / DOM 能力，幂等） */
export function installPageRuntime(view: WebviewElement): void {
  void view.executeJavaScript(buildRuntimeInstallScript()).catch(() => undefined)
}

/* webview 是否仍在加载（异常时按未加载处理，避免阻塞等待循环） */
function viewLoading(view: WebviewElement): boolean {
  try {
    return view.isLoading()
  } catch {
    return false
  }
}

/* 读取页面活动探针（脚本上下文销毁时返回 null，由调用方继续等待） */
async function probeActivity(
  view: WebviewElement
): Promise<{ readyState: string; pending: number; ageMs: number } | null> {
  try {
    const raw = (await view.executeJavaScript(buildActivityProbeScript())) as
      | { readyState?: string; pending?: number; ageMs?: number }
      | undefined
    if (!raw) {
      return null
    }
    return {
      readyState: raw.readyState ?? 'complete',
      pending: Number(raw.pending ?? 0),
      ageMs: Number(raw.ageMs ?? 0)
    }
  } catch {
    return null
  }
}

/* 动作后等待页面稳定：加载结束、无未完成请求、DOM 静默达到 quietMs 即返回 */
export async function waitForSettle(
  tabId: string,
  view: WebviewElement,
  options: { quietMs?: number; timeoutMs?: number; ignoreLoading?: boolean; networkTimeoutMs?: number } = {}
): Promise<number> {
  const quietMs = Math.max(Math.floor(options.quietMs ?? 60), 0)
  const timeoutMs = Math.max(Math.floor(options.timeoutMs ?? 800), 100)
  const networkTimeoutMs = Math.min(
    Math.max(Math.floor(options.networkTimeoutMs ?? 1200), 0),
    timeoutMs
  )
  const ignoreLoading = options.ignoreLoading === true
  const activity = activityOf(tabId)
  const started = performance.now()
  /* 加载事件缺失兜底：视图已不在加载但标记仍为 true 持续若干轮则纠正 */
  let staleLoadingRounds = 0
  while (performance.now() - started < timeoutMs) {
    const viewBusy = !ignoreLoading && viewLoading(view)
    if (!ignoreLoading && activity.loading && !viewBusy) {
      staleLoadingRounds += 1
      if (staleLoadingRounds >= 12) {
        activity.loading = false
      }
    } else {
      staleLoadingRounds = 0
    }
    if ((ignoreLoading || !activity.loading) && !viewBusy) {
      const state = await probeActivity(view)
      const elapsed = performance.now() - started
      if (state && state.readyState !== 'loading') {
        const quiet = state.ageMs >= quietMs
        const networkDone = state.pending <= 0
        /* 接口请求（含 SPA 慢接口）最多等 networkTimeoutMs 完成；无请求时以 400ms 兜底动画页 */
        if (quiet && (networkDone || elapsed >= networkTimeoutMs)) {
          break
        }
        if (!networkDone && elapsed >= networkTimeoutMs) {
          break
        }
        if (networkDone && !quiet && elapsed >= Math.min(400, networkTimeoutMs)) {
          break
        }
      }
    }
    await sleep(25)
  }
  const elapsed = Math.round(performance.now() - started)
  activity.lastSettleMs = elapsed
  return elapsed
}
