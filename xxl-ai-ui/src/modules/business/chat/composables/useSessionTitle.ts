/**
 * 会话标题编辑：维护编辑态与输入内容，保存时调用会话重命名接口。
 */
import { ref } from 'vue'
import { chatApi } from '../api'
import type { Session } from '@/modules/business/session/types'

export function useSessionTitle() {
  /** 正在编辑标题的会话 id */
  const editingSessionId = ref<number | undefined>(undefined)
  /** 标题编辑输入内容 */
  const editingTitle = ref('')

  /** 进入标题编辑态 */
  function startEditSessionTitle(session: Session) {
    editingSessionId.value = session.id
    editingTitle.value = session.title || ''
  }

  /** 保存标题（Enter / 失焦触发，最长50个字符） */
  function saveSessionTitle(session: Session) {
    if (editingSessionId.value !== session.id) return
    const title = editingTitle.value.trim()
    editingSessionId.value = undefined
    editingTitle.value = ''
    if (!title || title === session.title) return
    chatApi
      .renameSession(session.id, title)
      .then(() => {
        session.title = title
      })
      .catch(() => {})
  }

  /** 取消标题编辑 */
  function cancelSessionTitle() {
    editingSessionId.value = undefined
    editingTitle.value = ''
  }

  return { editingSessionId, editingTitle, startEditSessionTitle, saveSessionTitle, cancelSessionTitle }
}
