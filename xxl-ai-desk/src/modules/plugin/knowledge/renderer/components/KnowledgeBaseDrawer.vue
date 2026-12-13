<script setup lang="ts">
/*
 * 知识库编辑抽屉：名称 / 描述 / 嵌入模型 / 分片参数 / 状态。
 * @author xuxueli 2026-12-13
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { t } from '@modules/common/renderer/i18n'
import { modelTypeOf } from '@modules/common/shared/model'
import { useKnowledgeStore } from '@modules/plugin/knowledge/renderer/store'
import {
  CHUNK_OVERLAP_MAX,
  CHUNK_OVERLAP_MIN,
  CHUNK_SIZE_MAX,
  CHUNK_SIZE_MIN,
  DEFAULT_CHUNK_OVERLAP,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_TOP_K,
  KNOWLEDGE_DESCRIPTION_MAX_CHARS,
  KNOWLEDGE_NAME_MAX_CHARS,
  TOP_K_MAX,
  TOP_K_MIN,
  type KnowledgeBaseDTO
} from '@modules/plugin/knowledge/shared'
import type { ProviderDTO } from '@modules/settings/provider/shared'

const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{ draft?: KnowledgeBaseDTO | null }>()

const store = useKnowledgeStore()
const saving = ref(false)
const providers = ref<ProviderDTO[]>([])

/* 表单状态 */
const form = ref({
  id: 0,
  name: '',
  description: '',
  embedProviderId: null as number | null,
  embedModelId: '',
  chunkSize: DEFAULT_CHUNK_SIZE,
  chunkOverlap: DEFAULT_CHUNK_OVERLAP,
  topK: DEFAULT_TOP_K
})

const title = computed(() => (form.value.id ? t('knowledge.editTitle') : t('knowledge.newTitle')))

/* 当前供应商的嵌入模型 */
const embeddingModels = computed(() => {
  const provider = providers.value.find((item) => item.id === form.value.embedProviderId)
  return provider ? provider.models.filter((item) => modelTypeOf(item) === 'embedding') : []
})

/* 按草稿重置表单 */
function resetForm(): void {
  const draft = props.draft
  form.value = {
    id: draft?.id ?? 0,
    name: draft?.name ?? '',
    description: draft?.description ?? '',
    embedProviderId: draft?.embedProviderId ?? null,
    embedModelId: draft?.embedModelId ?? '',
    chunkSize: draft?.chunkSize ?? DEFAULT_CHUNK_SIZE,
    chunkOverlap: draft?.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP,
    topK: draft?.topK ?? DEFAULT_TOP_K
  }
}

/* 切换供应商时清空模型，避免保留不属于该供应商的模型 ID */
function onProviderChange(): void {
  form.value.embedModelId = ''
}

/* 分片变小后同步收敛重叠，避免提交后才由主进程报错 */
watch(
  () => form.value.chunkSize,
  (size) => {
    if (form.value.chunkOverlap >= size) {
      form.value.chunkOverlap = Math.max(CHUNK_OVERLAP_MIN, size - 1)
    }
  }
)

/* 保存 */
async function onSave(): Promise<void> {
  if (!form.value.name.trim()) {
    ElMessage.warning(t('knowledge.nameRequired'))
    return
  }
  if (!form.value.embedModelId) {
    ElMessage.warning(t('knowledge.embedRequired'))
    return
  }
  saving.value = true
  try {
    await store.saveBase({
      id: form.value.id || undefined,
      name: form.value.name,
      description: form.value.description,
      embedProviderId: form.value.embedProviderId ?? 0,
      embedModelId: form.value.embedModelId,
      chunkSize: form.value.chunkSize,
      chunkOverlap: form.value.chunkOverlap,
      topK: form.value.topK
    })
    ElMessage.success(t('knowledge.saved'))
    visible.value = false
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    saving.value = false
  }
}

/* 打开时重置并加载供应商：只展示启用且包含嵌入模型的供应商 */
watch(visible, async (opened) => {
  if (!opened) {
    return
  }
  resetForm()
  try {
    providers.value = (await api.provider.list()).filter(
      (item) =>
        item.enabled && item.models.some((model) => modelTypeOf(model) === 'embedding')
    )
    /* 原供应商已停用 / 已无嵌入模型：清空选择，避免下拉回显原始 id */
    if (
      form.value.embedProviderId !== null &&
      !providers.value.some((item) => item.id === form.value.embedProviderId)
    ) {
      form.value.embedProviderId = null
      form.value.embedModelId = ''
    } else {
      const current = providers.value.find((item) => item.id === form.value.embedProviderId)
      if (
        form.value.embedModelId &&
        !current?.models.some(
          (model) =>
            model.id === form.value.embedModelId && modelTypeOf(model) === 'embedding'
        )
      ) {
        form.value.embedModelId = ''
      }
    }
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
})
</script>

<template>
  <el-drawer v-model="visible" :title="title" size="720px" append-to-body>
    <div class="knowledge-form">
      <el-form label-position="top">
        <el-form-item :label="t('knowledge.name')" required>
          <el-input
            v-model="form.name"
            :maxlength="KNOWLEDGE_NAME_MAX_CHARS"
            show-word-limit
            :placeholder="t('knowledge.namePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('knowledge.description')">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            :maxlength="KNOWLEDGE_DESCRIPTION_MAX_CHARS"
            :placeholder="t('knowledge.descriptionPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('knowledge.embedProvider')" required>
          <el-select
            v-model="form.embedProviderId"
            style="width: 100%"
            :placeholder="t('knowledge.providerPlaceholder')"
            @change="onProviderChange"
          >
            <el-option
              v-for="provider in providers"
              :key="provider.id"
              :label="provider.name"
              :value="provider.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('knowledge.embedModel')" required>
          <el-select
            v-model="form.embedModelId"
            style="width: 100%"
            :placeholder="t('knowledge.modelPlaceholder')"
            :disabled="!form.embedProviderId"
          >
            <el-option
              v-for="model in embeddingModels"
              :key="model.id"
              :label="model.id"
              :value="model.id"
            />
          </el-select>
        </el-form-item>
      </el-form>

      <div class="form-section-title">{{ t('knowledge.params') }}</div>
      <div class="form-tip">{{ t('knowledge.paramsTip') }}</div>
      <div class="param-grid">
        <el-form-item :label="t('knowledge.chunkSize')">
          <el-input-number
            v-model="form.chunkSize"
            :min="CHUNK_SIZE_MIN"
            :max="CHUNK_SIZE_MAX"
            :step="100"
            controls-position="right"
          />
        </el-form-item>
        <el-form-item :label="t('knowledge.chunkOverlap')">
          <el-input-number
            v-model="form.chunkOverlap"
            :min="CHUNK_OVERLAP_MIN"
            :max="Math.min(CHUNK_OVERLAP_MAX, Math.max(CHUNK_OVERLAP_MIN, form.chunkSize - 1))"
            :step="10"
            controls-position="right"
          />
        </el-form-item>
        <el-form-item :label="t('knowledge.topK')">
          <el-input-number
            v-model="form.topK"
            :min="TOP_K_MIN"
            :max="TOP_K_MAX"
            controls-position="right"
          />
        </el-form-item>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="onSave">
        {{ t('common.save') }}
      </el-button>
    </template>
  </el-drawer>
</template>

<style scoped lang="scss">
.knowledge-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 12px;
  font-size: var(--desk-font-base);
}

.form-section-title {
  margin-top: 4px;
  font-weight: 600;
  color: var(--desk-text);
}

.form-tip {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
  line-height: 1.6;
}

.param-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
</style>
