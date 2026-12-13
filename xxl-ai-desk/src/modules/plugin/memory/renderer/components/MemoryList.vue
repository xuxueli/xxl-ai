<script setup lang="ts">
/*
 * 长期记忆列表：只展示已存在的记忆记录，提供全局开关、筛选与查看 / 编辑。
 * @author xuxueli 2026-12-05
 */
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useMemoryStore } from '@modules/plugin/memory/renderer/store'
import MemoryDrawer from '@modules/plugin/memory/renderer/components/MemoryDrawer.vue'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { formatLocaleDateTime } from '@modules/common/renderer/utils/format'
import { t } from '@modules/common/renderer/i18n'
import type { MemoryDTO } from '@modules/plugin/memory/shared'

const store = useMemoryStore()
const settings = useSettingsStore()

/* 记忆抽屉 */
const memoryVisible = ref(false)
const currentMemory = ref<MemoryDTO | null>(null)
const drawerMode = ref<'view' | 'edit'>('view')

/* 筛选：按项目名或记忆内容模糊匹配（点击查询或回车后生效） */
const keyword = ref('')
const queryKeyword = ref('')
const hasQuery = computed(() => Boolean(queryKeyword.value.trim()))
const filteredMemories = computed(() => {
  const query = queryKeyword.value.trim().toLowerCase()
  if (!query) {
    return store.memories
  }
  return store.memories.filter(
    (item) =>
      item.projectName.toLowerCase().includes(query) ||
      item.content.toLowerCase().includes(query)
  )
})

/* 分页：前端按固定页大小分页，筛选结果变化时收敛到有效页码 */
const PAGE_SIZE = 10
const page = ref(1)
const pagedMemories = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredMemories.value.slice(start, start + PAGE_SIZE)
})

watch(
  () => filteredMemories.value.length,
  (total) => {
    const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
    if (page.value > maxPage) {
      page.value = maxPage
    }
  }
)

/* 执行查询：输入框右侧按钮与回车共用 */
function onSearch(): void {
  queryKeyword.value = keyword.value
  page.value = 1
}

/* 全局开关：本地乐观更新，保存失败回滚并防止并发点击 */
const memoryEnabled = ref(settings.settings.memoryEnabled)
const memorySaving = ref(false)

watch(
  () => settings.settings.memoryEnabled,
  (value) => {
    memoryEnabled.value = value
  }
)

async function onToggle(value: boolean): Promise<void> {
  if (memorySaving.value) {
    return
  }
  memorySaving.value = true
  try {
    await settings.saveSetting('memoryEnabled', value)
  } catch (error) {
    memoryEnabled.value = !value
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    memorySaving.value = false
  }
}

onMounted(async () => {
  try {
    await store.loadMemories()
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
})

/* 输入框清空时立即撤销旧查询条件，避免空输入仍按旧关键字过滤 */
watch(keyword, (value) => {
  if (!value.trim() && queryKeyword.value) {
    onSearch()
  }
})

/* 记忆正文预览：压缩空白，避免多行 Markdown 撑高表格 */
function previewContent(content: string): string {
  return content.replace(/\s+/g, ' ').trim()
}

/* 悬浮提示宽度：取当前记忆内容列的实际宽度 */
const DEFAULT_TOOLTIP_WIDTH = 360
const tooltipWidth = ref(DEFAULT_TOOLTIP_WIDTH)
const tooltipStyle = computed(() => ({ width: `${tooltipWidth.value}px` }))

function onContentHover(event: MouseEvent): void {
  const cell = (event.currentTarget as HTMLElement).closest('td')
  tooltipWidth.value = cell?.offsetWidth || DEFAULT_TOOLTIP_WIDTH
}

/* 查看记忆 */
function onViewMemory(row: MemoryDTO): void {
  currentMemory.value = row
  drawerMode.value = 'view'
  memoryVisible.value = true
}

/* 修改记忆 */
function onEditMemory(row: MemoryDTO): void {
  currentMemory.value = row
  drawerMode.value = 'edit'
  memoryVisible.value = true
}
</script>

<template>
  <div class="memory-settings">
    <div class="memory-toolbar">
      <div class="memory-search-group">
        <el-input
          v-model="keyword"
          class="memory-search"
          :placeholder="t('memory.filterPlaceholder')"
          :aria-label="t('memory.filterPlaceholder')"
          clearable
          @keyup.enter="onSearch"
          @clear="onSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
        <el-button type="primary" @click="onSearch">
          <el-icon><Search /></el-icon>{{ t('memory.search') }}
        </el-button>
      </div>
      <div class="memory-switch">
        <span class="memory-switch-title">{{ t('memory.enabled') }}</span>
        <el-switch
          v-model="memoryEnabled"
          :loading="memorySaving"
          :disabled="memorySaving"
          :aria-label="t('memory.enabled')"
          @change="onToggle"
        />
      </div>
    </div>

    <el-table
      v-loading="store.loading"
      :data="pagedMemories"
      class="memory-table"
      style="width: 100%"
      row-key="projectId"
    >
      <!--
        列宽：项目固定宽度、记忆内容弹性占用剩余空间，更新时间与操作列固定宽度，
        保证操作列两个按钮完整展示，内容列拿到窗口加宽后的主要空间。
      -->
      <el-table-column
        :label="t('memory.project')"
        width="200"
        prop="projectName"
        show-overflow-tooltip
        class-name="memory-project-cell"
      />
      <el-table-column :label="t('memory.content')" min-width="300">
        <template #default="{ row }">
          <el-tooltip
            placement="bottom-start"
            popper-class="memory-content-tooltip"
            :popper-style="tooltipStyle"
            :boundaries-padding="12"
            :show-after="200"
            :enterable="true"
          >
            <span class="memory-preview" @mouseenter="onContentHover">
              {{ previewContent(row.content) }}
            </span>
            <template #content>
              <div class="memory-tooltip-content">{{ row.content }}</div>
            </template>
          </el-tooltip>
        </template>
      </el-table-column>
      <el-table-column :label="t('memory.updateTime')" width="170" align="center">
        <template #default="{ row }">
          {{ formatLocaleDateTime(row.updateTime, '-') }}
        </template>
      </el-table-column>
      <el-table-column :label="t('common.actions')" width="150" align="center">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button text type="primary" class="action-trigger" @click="onViewMemory(row)">
              {{ t('memory.view') }}
            </el-button>
            <el-button text type="primary" class="action-trigger" @click="onEditMemory(row)">
              {{ t('memory.edit') }}
            </el-button>
          </div>
        </template>
      </el-table-column>
      <template #empty>
        <el-empty
          :description="hasQuery ? t('memory.filterEmpty') : t('memory.empty')"
          :image-size="80"
        />
      </template>
    </el-table>

    <div v-if="filteredMemories.length" class="memory-pagination">
      <span class="memory-total">{{ t('memory.total', [filteredMemories.length]) }}</span>
      <el-pagination
        v-model:current-page="page"
        :page-size="PAGE_SIZE"
        :total="filteredMemories.length"
        layout="prev, pager, next"
        background
        hide-on-single-page
      />
    </div>

    <MemoryDrawer
      v-if="currentMemory"
      v-model:visible="memoryVisible"
      :memory="currentMemory"
      :mode="drawerMode"
    />
  </div>
</template>

<style scoped lang="scss">
.memory-settings {
  --el-font-size-base: var(--desk-font-base);
}

.memory-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

/* 查询区：输入框 + 查询按钮 */
.memory-search-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 全局开关：文案在左、开关在右，始终靠右对齐 */
.memory-switch {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.memory-switch-title {
  font-weight: 500;
  color: var(--desk-text);
}

.memory-search {
  width: 280px;
}

/* 项目名：主信息稍加权重 */
.memory-table :deep(.memory-project-cell .cell) {
  font-weight: 500;
  color: var(--desk-text);
}

/* 记忆预览：单行截断，悬浮提示展示全文 */
.memory-preview {
  display: block;
  overflow: hidden;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: default;
}

/* 记忆内容悬浮框：限定 teleport 浮层宽度与高度，超长内容内部滚动 */
:global(.memory-content-tooltip .memory-tooltip-content) {
  max-height: 200px;
  overflow: auto;
  font-size: var(--desk-font-sm);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 分页：总数在左，页码在右 */
.memory-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 14px;
  flex-wrap: wrap;
}

.memory-total {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
}

/* 操作区：查看 + 修改，单行不换行 */
.row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  white-space: nowrap;
}

/* 操作按钮：压缩内边距，避免窄列截断 */
.action-trigger {
  margin-left: 0;
  padding: 4px 6px;
}
</style>
