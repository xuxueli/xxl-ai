/**
 * 对话滚动：维护是否贴近底部、会话滚动位置缓存与平滑吸底。
 *   - 内容尺寸变化（流式追加、工具行、图片加载、展开折叠）统一经 ResizeObserver 驱动，贴近底部时下一帧吸底；
 *   - 非底部时展示「回到底部」按钮，流式输出不打断上翻阅读。
 *
 * @author xxl-ai 2026-12-27
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'

/** 贴近底部阈值（像素） */
const NEAR_BOTTOM_THRESHOLD = 80
/** 平滑滚动时长（毫秒） */
const SMOOTH_DURATION = 260

export function useChatScroll(
  chatBodyRef: Ref<HTMLElement | undefined>,
  contentRef: Ref<HTMLElement | undefined>
) {
  /** 是否贴近对话底部（控制「回到底部」按钮显隐与流式自动跟随） */
  const nearBottom = ref(true)
  /** 会话滚动位置：会话 id → scrollTop（切换会话后恢复阅读位置） */
  const scrollCache = new Map<number, number>()
  /** 对话内容尺寸观察器 */
  let contentObserver: ResizeObserver | null = null
  /** 待执行的 nearBottom 校准帧 */
  let syncFrame = 0
  /** 待执行的自动吸底帧 */
  let followFrame = 0
  /** 平滑滚动动画帧 */
  let smoothFrame = 0

  /** 记录当前会话滚动位置（切换 / 离开会话前调用） */
  function saveScrollPosition(sessionId: number | undefined) {
    const el = chatBodyRef.value
    if (!el || !sessionId) return
    scrollCache.set(sessionId, el.scrollTop)
  }

  /** 恢复指定会话滚动位置：无历史记录时定位到底部 */
  async function restoreScrollPosition(sessionId: number) {
    await nextTick()
    const el = chatBodyRef.value
    if (!el) return
    const top = scrollCache.get(sessionId)
    if (top === undefined) {
      nearBottom.value = true
      el.scrollTop = el.scrollHeight
      return
    }
    el.scrollTop = Math.min(top, el.scrollHeight)
    nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_THRESHOLD
  }

  /** 对话区域滚动：计算是否贴近底部 */
  function handleScroll() {
    if (smoothFrame) return
    const el = chatBodyRef.value
    if (!el) return
    nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_THRESHOLD
  }

  /** 下一帧校准是否贴近底部 */
  function scheduleNearBottomSync() {
    if (syncFrame) return
    syncFrame = requestAnimationFrame(() => {
      syncFrame = 0
      handleScroll()
    })
  }

  /** 回到对话底部（用户点击「回到底部」按钮，平滑滚动并恢复自动跟随） */
  function goBottom() {
    const el = chatBodyRef.value
    if (!el) return
    nearBottom.value = true
    smoothScrollBottom(el)
  }

  /** 自动跟随底部：仅当用户停留在底部附近时，合并到下一帧瞬时吸底 */
  function followBottom() {
    if (!nearBottom.value || followFrame || smoothFrame) return
    followFrame = requestAnimationFrame(() => {
      followFrame = 0
      if (!nearBottom.value || smoothFrame) return
      const el = chatBodyRef.value
      if (el) el.scrollTop = el.scrollHeight
    })
  }

  /** 立即定位到底部（进入 / 切换会话、发送消息、刷新恢复，不依赖 nearBottom） */
  async function jumpToBottom() {
    nearBottom.value = true
    await nextTick()
    const el = chatBodyRef.value
    if (el) el.scrollTop = el.scrollHeight
  }

  /**
   * 资源加载完成后校准吸底
   *   - 刷新进入会话时，Markdown 图片 / 字体异步加载会撑高正文；
   *   - 仅在用户仍停留在底部附近时校准，避免打断上翻阅读。
   */
  function pinBottomAfterAssets() {
    const body = chatBodyRef.value
    if (!body) return
    const pin = () => {
      if (nearBottom.value) void jumpToBottom()
    }
    requestAnimationFrame(pin)
    body.querySelectorAll('img').forEach((img) => {
      if (!img.complete) img.addEventListener('load', pin, { once: true })
    })
    if (document.readyState !== 'complete') {
      window.addEventListener('load', pin, { once: true })
    }
  }

  /** 取消进行中的平滑滚动（用户手动滚动时让出控制权） */
  function cancelSmoothScroll() {
    if (smoothFrame) {
      cancelAnimationFrame(smoothFrame)
      smoothFrame = 0
    }
  }

  /** 自定义快速平滑滚动到底部（easeOutCubic，约 260ms；目标高度逐帧重算以适配流式增长） */
  function smoothScrollBottom(el: HTMLElement) {
    cancelSmoothScroll()
    const startTop = el.scrollTop
    const startTime = performance.now()
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / SMOOTH_DURATION, 1)
      const targetTop = el.scrollHeight
      el.scrollTop = startTop + (targetTop - startTop) * easeOutCubic(progress)
      if (progress < 1) {
        smoothFrame = requestAnimationFrame(tick)
      } else {
        smoothFrame = 0
        nearBottom.value = true
      }
    }
    smoothFrame = requestAnimationFrame(tick)
  }

  /** 观察内容容器尺寸：贴近底部时吸底，否则校准 nearBottom */
  function observeContent(el: HTMLElement | null | undefined) {
    contentObserver?.disconnect()
    contentObserver = null
    if (!el) return
    contentObserver = new ResizeObserver(() => {
      if (nearBottom.value) followBottom()
      else scheduleNearBottomSync()
    })
    contentObserver.observe(el)
  }

  watch(contentRef, (el) => observeContent(el), { immediate: true })

  onMounted(() => {
    window.addEventListener('resize', scheduleNearBottomSync)
    window.addEventListener('wheel', cancelSmoothScroll, { passive: true })
    window.addEventListener('touchstart', cancelSmoothScroll, { passive: true })
  })

  onBeforeUnmount(() => {
    contentObserver?.disconnect()
    contentObserver = null
    cancelAnimationFrame(syncFrame)
    syncFrame = 0
    cancelAnimationFrame(followFrame)
    followFrame = 0
    cancelSmoothScroll()
    window.removeEventListener('resize', scheduleNearBottomSync)
    window.removeEventListener('wheel', cancelSmoothScroll)
    window.removeEventListener('touchstart', cancelSmoothScroll)
  })

  return {
    nearBottom,
    saveScrollPosition,
    restoreScrollPosition,
    handleScroll,
    goBottom,
    followBottom,
    jumpToBottom,
    pinBottomAfterAssets
  }
}
