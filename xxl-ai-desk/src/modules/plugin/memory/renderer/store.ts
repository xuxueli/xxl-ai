/*
 * 长期记忆状态：只维护已有记忆列表与手动保存。
 * @author xuxueli 2026-12-05
 */

import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@modules/common/renderer/api'
import type { MemoryDTO } from '@modules/plugin/memory/shared'

export const useMemoryStore = defineStore('memory', () => {
  /* 已有长期记忆（未生成记忆的项目不会出现） */
  const memories = ref<MemoryDTO[]>([])
  /* 列表加载状态 */
  const loading = ref(false)

  /* 加载长期记忆列表（按更新时间倒序） */
  async function loadMemories(): Promise<void> {
    loading.value = true
    try {
      memories.value = await api.memory.list()
    } finally {
      loading.value = false
    }
  }

  /* 保存记忆：清空内容后从列表移除；其余按更新时间重新排序，保持与主进程一致 */
  async function saveMemory(projectId: number, content: string): Promise<MemoryDTO> {
    const saved = await api.memory.save({ projectId, content })
    const next = memories.value.filter((item) => item.projectId !== projectId)
    if (saved.content.trim()) {
      next.push(saved)
    }
    memories.value = next.sort((a, b) => b.updateTime.localeCompare(a.updateTime))
    return saved
  }

  return {
    memories,
    loading,
    loadMemories,
    saveMemory
  }
})
