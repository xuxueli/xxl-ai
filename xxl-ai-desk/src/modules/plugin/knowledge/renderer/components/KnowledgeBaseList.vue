<script setup lang="ts">
/*
 * 知识库列表：新建 / 编辑 / 删除、状态切换与文档管理入口。
 * @author xuxueli 2026-12-13
 */
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { formatLocaleDateTime } from '@modules/common/renderer/utils/format'
import { t } from '@modules/common/renderer/i18n'
import { useKnowledgeStore } from '@modules/plugin/knowledge/renderer/store'
import KnowledgeBaseDrawer from './KnowledgeBaseDrawer.vue'
import type { KnowledgeBaseDTO } from '@modules/plugin/knowledge/shared'
import type { ProviderDTO } from '@modules/settings/provider/shared'

const emit = defineEmits<{ openDocs: [base: KnowledgeBaseDTO] }>()

const store = useKnowledgeStore()
const providers = ref<ProviderDTO[]>([])
const keyword = ref('')
const drawerVisible = ref(false)
const editing = ref<KnowledgeBaseDTO | null>(null)

/* 搜索 + 前端分页 */
const filteredBases = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  if (!query) {
    return store.bases
  }
  return store.bases.filter(
    (item) =>
      item.name.toLowerCase().includes(query) ||
      item.description.toLowerCase().includes(query)
  )
})
const PAGE_SIZE = 10
const page = ref(1)
const pagedBases = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredBases.value.slice(start, start + PAGE_SIZE)
})
watch(keyword, () => {
  page.value = 1
})
watch(
  () => filteredBases.value.length,
  (total) => {
    const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
    if (page.value > maxPage) {
      page.value = maxPage
    }
  }
)

/* 供应商名回显 */
const providerNames = computed(
  () => new Map(providers.value.map((item) => [item.id, item.name]))
)

function modelLabel(row: KnowledgeBaseDTO): string {
  const provider = providerNames.value.get(row.embedProviderId)
  return provider ? `${provider} · ${row.embedModelId}` : row.embedModelId
}

/* 加载 */
async function loadAll(): Promise<void> {
  try {
    await store.loadBases()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

onMounted(async () => {
  if (!store.loaded) {
    await loadAll()
  }
  try {
    providers.value = await api.provider.list()
  } catch {
    /* 供应商列表仅用于展示名称，失败不阻断知识库列表 */
  }
})

/* 新建 / 编辑 */
function onCreate(): void {
  editing.value = null
  drawerVisible.value = true
}

function onEdit(row: KnowledgeBaseDTO): void {
  editing.value = row
  drawerVisible.value = true
}

/* 删除 */
async function onDelete(row: KnowledgeBaseDTO): Promise<void> {
  try {
    await ElMessageBox.confirm(
      t('knowledge.deleteBaseConfirm', [row.name]),
      t('knowledge.deleteBase'),
      {
        type: 'warning',
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel')
      }
    )
  } catch {
    return
  }
  try {
    await store.removeBase(row.id)
    ElMessage.success(t('knowledge.deleted'))
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 文档管理 */
function onOpenDocs(row: KnowledgeBaseDTO): void {
  emit('openDocs', row)
}
</script>

<template>
  <div class="knowledge-list">
    <div class="knowledge-toolbar">
      <el-input
        v-model="keyword"
        class="knowledge-search"
        :placeholder="t('knowledge.filterPlaceholder')"
        clearable
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
      <el-button type="primary" @click="onCreate">
        <el-icon><Plus /></el-icon>{{ t('knowledge.newBase') }}
      </el-button>
    </div>

    <el-table v-loading="store.loading" :data="pagedBases" style="width: 100%" row-key="id">
      <el-table-column :label="t('knowledge.name')" min-width="160" prop="name" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="base-name">{{ row.name }}</span>
        </template>
      </el-table-column>
      <el-table-column
        :label="t('knowledge.description')"
        min-width="200"
        prop="description"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          {{ row.description || t('common.noDescription') }}
        </template>
      </el-table-column>
      <el-table-column :label="t('knowledge.modelName')" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">{{ modelLabel(row) }}</template>
      </el-table-column>
      <el-table-column :label="t('knowledge.docCount')" width="90" align="center">
        <template #default="{ row }">{{ row.docCount }}</template>
      </el-table-column>
      <el-table-column :label="t('knowledge.updateTime')" width="160" align="center">
        <template #default="{ row }">
          {{ formatLocaleDateTime(row.updateTime, '-') }}
        </template>
      </el-table-column>
      <el-table-column :label="t('common.actions')" width="210" align="center">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button text type="primary" class="action-trigger" @click="onOpenDocs(row)">
              {{ t('knowledge.docManage') }}
            </el-button>
            <el-button text type="primary" class="action-trigger" @click="onEdit(row)">
              {{ t('common.edit') }}
            </el-button>
            <el-button text type="danger" class="action-trigger" @click="onDelete(row)">
              {{ t('common.delete') }}
            </el-button>
          </div>
        </template>
      </el-table-column>
      <template #empty>
        <el-empty :description="t('knowledge.empty')" :image-size="80" />
      </template>
    </el-table>

    <div v-if="filteredBases.length" class="knowledge-pagination">
      <span class="knowledge-total">{{ t('knowledge.total', [filteredBases.length]) }}</span>
      <el-pagination
        v-model:current-page="page"
        :page-size="PAGE_SIZE"
        :total="filteredBases.length"
        layout="prev, pager, next"
        background
        hide-on-single-page
      />
    </div>

    <KnowledgeBaseDrawer v-model:visible="drawerVisible" :draft="editing" />
  </div>
</template>

<style scoped lang="scss">
.knowledge-list {
  --el-font-size-base: var(--desk-font-base);
}

.knowledge-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.knowledge-search {
  width: 280px;
}

.base-name {
  font-weight: 500;
  color: var(--desk-text);
}

.knowledge-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 14px;
  flex-wrap: wrap;
}

.knowledge-total {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
}

.row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  white-space: nowrap;
}

.action-trigger {
  margin-left: 0;
  padding: 4px 6px;
}
</style>
