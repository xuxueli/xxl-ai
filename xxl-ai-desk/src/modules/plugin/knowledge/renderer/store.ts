/*
 * 知识库渲染层状态：知识库列表与增删改。
 * @author xuxueli 2026-12-13
 */

import { ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@modules/common/renderer/api'
import type { KnowledgeBaseDTO, KnowledgeBaseSaveInput } from '../shared'

export const useKnowledgeStore = defineStore('knowledge', () => {
  const bases = ref<KnowledgeBaseDTO[]>([])
  const loading = ref(false)
  const loaded = ref(false)

  /* 加载知识库列表（含文档数） */
  async function loadBases(): Promise<void> {
    loading.value = true
    try {
      bases.value = await api.knowledge.listBases()
      loaded.value = true
    } finally {
      loading.value = false
    }
  }

  /* 新建 / 编辑知识库 */
  async function saveBase(input: KnowledgeBaseSaveInput): Promise<KnowledgeBaseDTO> {
    /* 转纯数据，避免 Vue 响应式代理经 IPC 克隆失败 */
    const payload = JSON.parse(JSON.stringify(input)) as KnowledgeBaseSaveInput
    const saved = await api.knowledge.saveBase(payload)
    await loadBases()
    return saved
  }

  /* 删除知识库 */
  async function removeBase(id: number): Promise<void> {
    await api.knowledge.removeBase(id)
    await loadBases()
  }

  return { bases, loading, loaded, loadBases, saveBase, removeBase }
})
