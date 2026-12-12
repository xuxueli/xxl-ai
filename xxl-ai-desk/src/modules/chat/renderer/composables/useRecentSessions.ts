/*
 * 最近会话 key：
 *      - 对话页内按使用顺序保留最近会话 key（队首最新，上限由 RECENT_SESSION_LIMIT 控制），
 *      - 供对话页挂载会话面板并做 LRU 淘汰；草稿转为真实会话后移除草稿 key。
 * @author xuxueli 2026-12-13
 */

import { ref, watch, type Ref } from 'vue'
import { DRAFT_SESSION_KEY } from '@modules/toolPanel/toolPanel/renderer'

/* 同时挂载的会话面板上限 */
const RECENT_SESSION_LIMIT = 10

/* 追踪当前会话并按使用顺序维护最近会话 key */
export function useRecentSessions(currentKey: Ref<string>) {
  /* 最近使用的会话 key：队首为当前会话，超出上限从队尾淘汰 */
  const recentKeys = ref<string[]>([])

  watch(
    currentKey,
    (key, previous) => {
      const next = [key, ...recentKeys.value.filter((item) => item !== key)]
      /* 草稿创建为真实会话 / 切换到其它会话后，草稿面板不再保留 */
      if (previous === DRAFT_SESSION_KEY && key !== DRAFT_SESSION_KEY) {
        const index = next.indexOf(DRAFT_SESSION_KEY)
        if (index >= 0) {
          next.splice(index, 1)
        }
      }
      recentKeys.value = next.slice(0, RECENT_SESSION_LIMIT)
    },
    { immediate: true }
  )

  return { recentKeys }
}
