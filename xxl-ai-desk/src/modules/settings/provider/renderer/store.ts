/*
 * 供应商状态：列表、启停、远程模型查询。
 * @author xuxueli 2026-11-07
 */

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@modules/common/renderer/api'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { isSessionModel } from '@modules/common/shared/model'
import type { ProviderDTO, ProviderModelQuery } from '@modules/settings/provider/shared'

export const useProviderStore = defineStore('provider', () => {
  const settings = useSettingsStore()
  const providers = ref<ProviderDTO[]>([])
  const loaded = ref(false)

  /* 已启用的供应商 */
  const enabledProviders = computed(() => providers.value.filter((item) => item.enabled))

  /* 会话可选供应商：启用的供应商 + 通用 / 对话模型（新建对话与定时任务共用） */
  const sessionProviders = computed(() =>
    enabledProviders.value
      .map((item) => ({ ...item, models: item.models.filter((model) => isSessionModel(model)) }))
      .filter((item) => item.models.length > 0)
  )

  /* 新建会话目标：默认供应商 / 模型不可用时回落到首个可用模型 */
  function resolveSessionTarget(
    providerId: number,
    modelId: string
  ): { providerId: number; modelId: string } {
    const preferred = sessionProviders.value.find((item) => item.id === providerId)
    if (preferred?.models.some((item) => item.id === modelId)) {
      return { providerId, modelId }
    }
    const first = sessionProviders.value[0]
    return first
      ? { providerId: first.id, modelId: first.models[0].id }
      : { providerId: 0, modelId: '' }
  }

  /* 修正并落库新建会话默认模型：供应商停用 / 模型移除后立即回落到可用项 */
  async function ensureSessionTarget(): Promise<void> {
    const defaults = settings.settings.sessionDefaults
    const target = resolveSessionTarget(defaults.providerId, defaults.modelId)
    if (target.providerId === defaults.providerId && target.modelId === defaults.modelId) {
      return
    }
    await settings.saveSessionDefaults(target)
  }

  /* 加载供应商列表 */
  async function load(): Promise<void> {
    providers.value = await api.provider.list()
    loaded.value = true
    await ensureSessionTarget()
  }

  /* 保存供应商并刷新列表 */
  async function save(dto: Partial<ProviderDTO>): Promise<ProviderDTO> {
    const saved = await api.provider.save(dto)
    providers.value = await api.provider.list()
    if (!settings.settings.sessionDefaults.providerId) {
      await selectProvider(saved.id)
    }
    await ensureSessionTarget()
    return saved
  }

  /* 删除供应商并刷新列表；删除当前供应商时切到列表首个 */
  async function remove(id: number): Promise<void> {
    await api.provider.remove(id)
    providers.value = await api.provider.list()
    if (settings.settings.sessionDefaults.providerId === id) {
      await selectProvider(providers.value[0]?.id ?? 0)
    }
    await ensureSessionTarget()
  }

  /* 切换当前供应商（同步默认模型） */
  async function selectProvider(providerId: number): Promise<void> {
    const provider = providers.value.find((item) => item.id === providerId)
    /* 默认模型必须是可对话模型，嵌入 / 文生图模型不进入会话 */
    await settings.selectProvider(
      providerId,
      provider?.models.find((model) => isSessionModel(model))?.id ?? ''
    )
  }

  /* 远程查询可用模型（不落库） */
  async function queryRemoteModels(input: ProviderModelQuery): Promise<string[]> {
    return api.provider.remoteModels(input)
  }

  return {
    providers,
    loaded,
    enabledProviders,
    sessionProviders,
    load,
    save,
    remove,
    queryRemoteModels,
    selectProvider,
    resolveSessionTarget
  }
})
