/**
 * 发送队列状态：按会话维护待发送消息（仅内存驻留），提供入队、出队、移除与清空操作。
 */
import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import type { SessionAttachment } from '@/modules/business/session/types'

/** 单条待发送消息：id 用于移除，text 为正文，attachments 为本轮附件 */
export interface QueuedMessage {
  id: string
  text: string
  attachments: SessionAttachment[]
}

export function useMessageQueue(currentSessionId: Ref<number | undefined>) {
  /** 发送队列：会话 id → 待发送消息（仅内存驻留，不落库） */
  const sendQueues = ref<Record<number, QueuedMessage[]>>({})
  /** 当前会话待发送队列（供输入框上方展示） */
  const currentQueue = computed(() => (currentSessionId.value ? (sendQueues.value[currentSessionId.value] ?? []) : []))
  /** 正在驱动队列的会话，避免重复出队 */
  const drainingSessions = new Set<number>()
  /** 队列项自增序号（仅内存使用，用于生成移除标识） */
  const queueSeq = ref(0)

  /** 写入指定会话队列：空队列时删除键，避免残留空数组 */
  function writeQueue(sessionId: number, items: QueuedMessage[]) {
    if (items.length > 0) {
      sendQueues.value = { ...sendQueues.value, [sessionId]: items }
    } else {
      const next = { ...sendQueues.value }
      delete next[sessionId]
      sendQueues.value = next
    }
  }

  /** 入队：追加到该会话队尾 */
  function enqueueMessage(sessionId: number, text: string, attachments: SessionAttachment[]) {
    writeQueue(sessionId, [...(sendQueues.value[sessionId] ?? []), { id: `q-${++queueSeq.value}`, text, attachments }])
  }

  /** 队列预览文案：正文优先，仅有附件时取首个文件名 */
  function queueLabel(item: QueuedMessage): string {
    return item.text || item.attachments[0]?.name || ''
  }

  /** 出队：取走队首 */
  function shiftQueuedMessage(sessionId: number): QueuedMessage | undefined {
    const queue = sendQueues.value[sessionId]
    if (!queue || queue.length === 0) return undefined
    const [next, ...rest] = queue
    writeQueue(sessionId, rest)
    return next
  }

  /** 移除当前会话的某条排队消息 */
  function removeQueuedMessage(itemId: string) {
    const sessionId = currentSessionId.value
    if (!sessionId) return
    writeQueue(
      sessionId,
      (sendQueues.value[sessionId] ?? []).filter((item) => item.id !== itemId)
    )
  }

  /** 清空指定会话队列 */
  function clearQueue(sessionId: number) {
    if (sendQueues.value[sessionId]) writeQueue(sessionId, [])
  }

  return {
    currentQueue,
    drainingSessions,
    enqueueMessage,
    queueLabel,
    shiftQueuedMessage,
    removeQueuedMessage,
    clearQueue
  }
}
