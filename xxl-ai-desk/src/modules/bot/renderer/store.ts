/*
 * Bot 渲染层状态：定义、对话消息、任务列表、流式增量与发送队列。
 * @author xuxueli 2026-12-13
 */

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@modules/common/renderer/api'
import type {
  BotChangedEvent,
  BotDTO,
  BotInspectionStatusDTO,
  BotMessageDTO,
  BotSaveInput,
  BotTaskDTO
} from '../shared'

/* 排队消息 */
interface QueuedMessage {
  id: string
  text: string
}

/* 本地唯一 id */
function uid(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export const useBotStore = defineStore('bot', () => {
  const bot = ref<BotDTO | null>(null)
  const messages = ref<BotMessageDTO[]>([])
  const tasks = ref<BotTaskDTO[]>([])
  const inspectionStatus = ref<BotInspectionStatusDTO>({ lastRunAt: '', nextRunAt: '' })
  const queue = ref<QueuedMessage[]>([])
  const streaming = ref(false)
  const loading = ref(false)
  let unbind: (() => void) | null = null
  let draining = false

  /* 配置是否可用 */
  const configured = computed(
    () =>
      Boolean(bot.value?.enabled) &&
      Boolean(bot.value?.providerId) &&
      Boolean(bot.value?.modelId) &&
      (bot.value?.projectBindings.length ?? 0) > 0
  )

  /* 上插 / 替换消息 */
  function upsert(message: BotMessageDTO): void {
    const index = messages.value.findIndex((item) => item.id === message.id)
    if (index >= 0) {
      messages.value[index] = message
    } else {
      messages.value.push(message)
    }
    if (message.role === 'bot' && message.status !== 'running') {
      streaming.value = false
      if (message.status === 'error') {
        queue.value = []
      }
      /* 等主进程本轮 finally 收尾后再发下一条，避免 busy 提示 */
      setTimeout(() => {
        void drain()
      }, 120)
    }
  }

  /* 事件处理 */
  function handle(event: BotChangedEvent): void {
    if (event.type === 'definition') {
      void loadBot()
      return
    }
    if (event.type === 'message') {
      upsert(event.message)
      return
    }
    if (event.type === 'message-delta') {
      const message = messages.value.find((item) => item.id === event.id)
      if (message) {
        message.content += event.text
      }
      streaming.value = true
      return
    }
    if (event.type === 'task') {
      void loadTasks()
    }
  }

  /* 绑定事件 */
  function bind(): void {
    if (unbind) {
      return
    }
    unbind = api.bot.onChanged(handle)
  }

  /* 解绑事件 */
  function unbindEvents(): void {
    unbind?.()
    unbind = null
  }

  async function loadBot(): Promise<void> {
    bot.value = await api.bot.get()
  }

  async function loadMessages(): Promise<void> {
    messages.value = await api.bot.messages(200)
  }

  async function loadTasks(): Promise<void> {
    tasks.value = await api.bot.listTasks()
  }

  async function loadInspectionStatus(): Promise<void> {
    inspectionStatus.value = await api.bot.inspectionStatus()
  }

  /* 实际发送一条消息 */
  async function dispatch(text: string): Promise<void> {
    streaming.value = true
    try {
      await api.bot.send(text)
    } catch (error) {
      streaming.value = false
      queue.value = []
      throw error
    }
  }

  /* 发送队列：空闲时直接发，生成中排队 */
  async function send(text: string): Promise<void> {
    const content = text.trim()
    if (!content || !configured.value) {
      return
    }
    if (streaming.value) {
      queue.value.push({ id: uid(), text: content })
      return
    }
    await dispatch(content)
  }

  /* 驱动队列 */
  async function drain(): Promise<void> {
    if (draining || streaming.value) {
      return
    }
    draining = true
    try {
      while (!streaming.value && queue.value.length > 0) {
        const next = queue.value.shift()
        if (!next) {
          break
        }
        await dispatch(next.text)
      }
    } catch {
      /* dispatch 已清理队列 */
    } finally {
      draining = false
    }
  }

  /* 移除排队消息 */
  function removeQueued(id: string): void {
    queue.value = queue.value.filter((item) => item.id !== id)
  }

  async function removeMessage(id: number): Promise<void> {
    await api.bot.removeMessage(id)
    messages.value = messages.value.filter((item) => item.id !== id)
  }

  async function clearMessages(): Promise<void> {
    await api.bot.clearMessages()
    messages.value = []
    queue.value = []
    streaming.value = false
  }

  async function removeTask(id: number): Promise<void> {
    await api.bot.deleteTask(id)
    tasks.value = tasks.value.filter((item) => item.id !== id)
  }

  async function abort(): Promise<void> {
    queue.value = []
    await api.bot.abort()
  }

  async function save(input: BotSaveInput): Promise<void> {
    bot.value = await api.bot.save(input)
  }

  async function loadAll(): Promise<void> {
    loading.value = true
    try {
      await Promise.all([loadBot(), loadMessages(), loadTasks()])
    } finally {
      loading.value = false
    }
  }

  return {
    bot,
    messages,
    tasks,
    inspectionStatus,
    queue,
    streaming,
    loading,
    configured,
    bind,
    unbindEvents,
    loadBot,
    loadMessages,
    loadTasks,
    loadInspectionStatus,
    loadAll,
    send,
    abort,
    save,
    removeMessage,
    clearMessages,
    removeTask,
    removeQueued
  }
})
