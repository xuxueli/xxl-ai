/**
 * 对话滚动：维护是否贴近底部、会话滚动位置缓存与平滑吸底。
 *   - 展开卡片 / 追加内容不触发 scroll，通过观察内容变化校准；
 *   - 非底部时展示「回到底部」按钮，流式输出不打断上翻阅读。
 *
 * @author xxl-ai 2026-12-27
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Ref } from 'vue'

/** 贴近底部阈值（像素） */
const NEAR_BOTTOM_THRESHOLD = 80
/** 平滑滚动时长（毫秒） */
const SMOOTH_DURATION = 260

export function useChatScroll(chatBodyRef: Ref<HTMLElement | undefined>) {
  /** 是否贴近对话底部（控制「回到底部」按钮显隐与流式自动跟随） */
  const nearBottom = ref(true)
  /** 会话滚动位置：会话 id → scrollTop（切换会话后恢复阅读位置） */
  const scrollCache = new Map<number, number>()
  /** 对话内容变化观察器 */
  let layoutObserver: MutationObserver | null = null
  /** 待执行的校准帧 */
  let syncFrame = 0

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
    const el = chatBodyRef.value
    if (!el) return
    nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_THRESHOLD
  }

  /**
   * 下一帧校准是否贴近底部
   *   - 延后到帧尾：流式追加时 followBottom 先在同帧微任务吸底，再按真实位置判定，避免误显按钮。
   */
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

  /** 自动跟随底部：仅当用户停留在底部附近时瞬时吸底 */
  async function followBottom() {
    if (!nearBottom.value) return
    await jumpToBottom()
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

  /** 自定义快速平滑滚动到底部（easeOutCubic，约 260ms） */
  function smoothScrollBottom(el: HTMLElement) {
    const targetTop = el.scrollHeight
    const startTop = el.scrollTop
    const distance = targetTop - startTop
    if (distance <= 0) return
    const startTime = performance.now()
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / SMOOTH_DURATION, 1)
      el.scrollTop = startTop + distance * easeOutCubic(progress)
      if (progress < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }

  onMounted(() => {
    // 内容高度变化后校准底部距离（展开卡片、流式追加、图片加载）
    const body = chatBodyRef.value
    if (body) {
      layoutObserver = new MutationObserver(scheduleNearBottomSync)
      layoutObserver.observe(body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] })
    }
    window.addEventListener('resize', scheduleNearBottomSync)
  })

  onBeforeUnmount(() => {
    layoutObserver?.disconnect()
    layoutObserver = null
    cancelAnimationFrame(syncFrame)
    syncFrame = 0
    window.removeEventListener('resize', scheduleNearBottomSync)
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
