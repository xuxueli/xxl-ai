/**
 * 移动端触摸手势防护：禁用双指缩放与双击放大（旧版 iOS Safari 兜底）。
 *
 * @author xxl-ai 2026-12-27
 */
import { onBeforeUnmount, onMounted } from 'vue'

export function useTouchGestureGuard() {
  /** 最近一次触摸结束时间：用于双击放大兜底判定 */
  let lastTouchEndTime = 0

  /** iOS 手势事件阻止默认行为 */
  function preventTouchGesture(event: Event) {
    event.preventDefault()
  }

  /** 双击放大兜底：非可编辑目标 300ms 内连续触摸结束则阻止默认行为 */
  function preventDoubleTapZoom(event: TouchEvent) {
    const now = Date.now()
    const target = event.target
    const editable = target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')
    if (!editable && now - lastTouchEndTime <= 300) {
      event.preventDefault()
    }
    lastTouchEndTime = now
  }

  onMounted(() => {
    // gesture 事件仅 iOS Safari 触发，touchend 仅触屏触发，桌面端不受影响
    document.addEventListener('gesturestart', preventTouchGesture, { passive: false })
    document.addEventListener('gesturechange', preventTouchGesture, { passive: false })
    document.addEventListener('touchend', preventDoubleTapZoom, { passive: false })
  })

  onBeforeUnmount(() => {
    document.removeEventListener('gesturestart', preventTouchGesture)
    document.removeEventListener('gesturechange', preventTouchGesture)
    document.removeEventListener('touchend', preventDoubleTapZoom)
  })
}
