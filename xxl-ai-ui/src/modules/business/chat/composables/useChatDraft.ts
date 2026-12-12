/**
 * 对话草稿缓存：按会话隔离缓存输入内容，切换会话时保存旧草稿、载入目标草稿并清空附件。
 */
import { computed, watch } from 'vue'
import type { Ref } from 'vue'

export function useChatDraft(options: {
  /* 当前会话 id（新建会话为空） */
  currentSessionId: Ref<number | undefined>
  /* 输入框正文 */
  inputText: Ref<string>
  /* 清空待发送附件（切换会话时附件不跨会话保留） */
  clearAttachments: () => void
}) {
  /** 会话 key（s{id} / new）→ 草稿内容 */
  const draftCache = new Map<string, string>()
  /** 当前草稿归属：已有会话按 id，新建会话统一为 new */
  const draftKey = computed(() => (options.currentSessionId.value ? `s${options.currentSessionId.value}` : 'new'))

  /* 切换会话：保存旧会话草稿并载入目标会话草稿；附件不跨会话保留 */
  watch(draftKey, (key, previous) => {
    if (previous) draftCache.set(previous, options.inputText.value)
    options.inputText.value = draftCache.get(key) ?? ''
    options.clearAttachments()
  })
}
