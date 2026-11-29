/**
 * 秒级时钟：生成中实时刷新轮次耗时，结束后停止计时。
 */
import { onBeforeUnmount, ref, watch } from 'vue'

/**
 * 按活动状态启停秒级时钟
 *
 * @param active 是否处于生成中（true 时每秒刷新）
 * @returns 当前时间戳（毫秒）
 */
export function useNow(active: () => boolean) {
  const now = ref(Date.now())
  let timer: number | undefined

  function stop() {
    if (timer !== undefined) {
      window.clearInterval(timer)
      timer = undefined
    }
  }

  watch(
    active,
    (value) => {
      stop()
      if (!value) return
      now.value = Date.now()
      timer = window.setInterval(() => {
        now.value = Date.now()
      }, 1000)
    },
    { immediate: true }
  )

  onBeforeUnmount(stop)

  return now
}
