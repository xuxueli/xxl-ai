/*
 * 页面可见性：跟踪 document.hidden，供轮询类逻辑在页面不可见时暂停、恢复时刷新。
 *   - 多个调用方共享同一份可见状态与事件监听；
 *   - 只在渲染进程组件内使用，卸载时自动退订。
 *
 * @author xuxueli 2026-11-29
 */

import { onBeforeUnmount, readonly, ref } from 'vue'

/* 共享可见状态：与 document.hidden 相反 */
const visible = ref(!document.hidden)

/* 当前订阅数：归零时移除事件监听 */
let subscribers = 0

function sync(): void {
  visible.value = !document.hidden
}

/* 订阅页面可见性 */
export function useDocumentVisible() {
  if (subscribers === 0) {
    document.addEventListener('visibilitychange', sync)
  }
  subscribers += 1
  sync()
  onBeforeUnmount(() => {
    subscribers -= 1
    if (subscribers === 0) {
      document.removeEventListener('visibilitychange', sync)
    }
  })
  return readonly(visible)
}
