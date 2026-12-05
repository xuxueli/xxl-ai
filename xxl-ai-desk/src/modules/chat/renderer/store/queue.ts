/*
 * 会话发送队列：按会话维护待发送消息，当前轮正常结束后由 chat store 取队首发送。
 *   - 队列按会话隔离，只驻留渲染层内存，不落库、跨重启清空；
 *   - 空队列自动删除会话键，避免残留空数组。
 * @author xuxueli 2026-12-05
 */

import type { Ref } from 'vue'
import { computed, ref } from 'vue'
import { uid } from '@modules/chat/renderer/store/messageMapping'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'

/* 单条排队消息：id 用于移除，text 为用户输入，attachments 为本轮上传文件 */
export interface QueuedMessage {
  id: string
  text: string
  attachments: WorkspaceFile[]
}

/* 队列依赖的响应式上下文 */
export interface ChatQueueContext {
  /* 当前展示的会话 id */
  currentId: Ref<number>
}

/* 创建会话发送队列 */
export function createChatQueue(context: ChatQueueContext) {
  /* 各会话发送队列 */
  const queues = ref<Record<number, QueuedMessage[]>>({})

  /* 当前会话的发送队列（供输入框展示） */
  const currentQueue = computed<QueuedMessage[]>(
    () => queues.value[context.currentId.value] ?? []
  )

  /* 写入某会话队列：空队列时删除键，避免残留空数组 */
  function write(sessionId: number, items: QueuedMessage[]): void {
    const nextQueues = { ...queues.value }
    if (items.length > 0) {
      nextQueues[sessionId] = items
    } else {
      delete nextQueues[sessionId]
    }
    queues.value = nextQueues
  }

  /* 入队：追加到该会话队尾 */
  function enqueue(sessionId: number, text: string, attachments: WorkspaceFile[] = []): void {
    const item: QueuedMessage = { id: uid(), text, attachments }
    write(sessionId, [...(queues.value[sessionId] ?? []), item])
  }

  /* 出队：取走队首并返回 */
  function shift(sessionId: number): QueuedMessage | undefined {
    const queue = queues.value[sessionId]
    if (!queue || queue.length === 0) {
      return undefined
    }
    const [next, ...rest] = queue
    write(sessionId, rest)
    return next
  }

  /* 移除当前会话的某条排队消息 */
  function remove(itemId: string): void {
    const sessionId = context.currentId.value
    const queue = queues.value[sessionId]
    if (!queue) {
      return
    }
    write(
      sessionId,
      queue.filter((item) => item.id !== itemId)
    )
  }

  /* 清空指定会话队列 */
  function clear(sessionId: number): void {
    if (!queues.value[sessionId]) {
      return
    }
    write(sessionId, [])
  }

  /* 清理已不存在会话的队列（项目级联删除等不经过 removeSession 的场景） */
  function prune(validSessionIds: number[]): void {
    const valid = new Set(validSessionIds)
    const stale = Object.keys(queues.value).filter((id) => !valid.has(Number(id)))
    if (stale.length === 0) {
      return
    }
    const nextQueues = { ...queues.value }
    for (const id of stale) {
      delete nextQueues[Number(id)]
    }
    queues.value = nextQueues
  }

  return { currentQueue, enqueue, shift, remove, clear, prune }
}
