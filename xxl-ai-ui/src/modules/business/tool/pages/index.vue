<!--
  内置工具（扩展中心 → 内置工具）
  功能：按分类展示平台内置的文件、终端工具能力目录（只读）；是否启用由 Agent 配置决定
  @author xxl-ai 2026-11-29
-->
<template>
  <div class="app-container">
    <div class="content-inner" v-loading="loading">
      <div class="tool-intro">{{ t('business.tool.intro') }}</div>

      <section v-for="group in groups" :key="group.category" class="tool-group">
        <div class="tool-group-head" @click="toggleGroup(group.category)">
          <el-icon class="tool-group-arrow" :class="{ expanded: isExpanded(group.category) }">
            <CaretRight />
          </el-icon>
          <div class="tool-group-main">
            <div class="tool-group-title-row">
              <span class="tool-group-title">{{ t(`business.tool.category.${group.category}`) }}</span>
              <span class="tool-group-count">{{ t('business.tool.count', [group.tools.length]) }}</span>
            </div>
            <div class="tool-group-desc">{{ t(`business.tool.categoryDesc.${group.category}`) }}</div>
          </div>
        </div>
        <el-table v-if="isExpanded(group.category)" class="tool-group-detail" :data="group.tools" row-key="name">
          <el-table-column :label="t('business.tool.name')" min-width="300">
            <template #default="{ row }">
              <div class="tool-name">{{ toolText(row.name, 'title') }}</div>
              <div class="tool-desc">{{ toolText(row.name, 'desc') }}</div>
            </template>
          </el-table-column>
          <el-table-column :label="t('business.tool.identifier')" min-width="160">
            <template #default="{ row }">
              <span class="tool-id">{{ row.name }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('business.tool.permission')" min-width="120" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.readOnly ? 'info' : 'warning'">
                {{ row.readOnly ? t('business.tool.readOnly') : t('business.tool.writable') }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>
      </section>

      <el-empty v-if="!loading && groups.length === 0" :description="t('business.tool.empty')" />
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'BuiltinTool' })
import { computed, ref } from 'vue'
import { t } from '@/i18n'
import type { MessageKey } from '@/i18n'
import { builtinToolApi } from '../api'
import type { BuiltinTool, BuiltinToolCategory } from '../types'

// ---------------------- 响应式数据 ----------------------

/** 工具目录与加载态 */
const loading = ref(true)
const tools = ref<BuiltinTool[]>([])

/** 已展开的分类（默认全部折叠） */
const expandedKeys = ref<BuiltinToolCategory[]>([])

/** 分类是否已展开 */
function isExpanded(key: BuiltinToolCategory): boolean {
  return expandedKeys.value.includes(key)
}

/** 展开 / 折叠分类 */
function toggleGroup(key: BuiltinToolCategory) {
  expandedKeys.value = isExpanded(key)
    ? expandedKeys.value.filter((item) => item !== key)
    : [...expandedKeys.value, key]
}

/** 按分类分组，分组顺序取目录中首次出现的顺序 */
const groups = computed(() => {
  const map = new Map<BuiltinToolCategory, BuiltinTool[]>()
  for (const tool of tools.value) {
    const list = map.get(tool.category) ?? []
    list.push(tool)
    map.set(tool.category, list)
  }
  return Array.from(map, ([category, list]) => ({ category, tools: list }))
})

/** 工具文案：目录由后端下发，未知名称回退 key（t 内建回落） */
function toolText(name: string, field: 'title' | 'desc'): string {
  return t(`business.tool.${field}.${name}` as MessageKey)
}

// ---------------------- 页面初始化 ----------------------

/** 加载内置工具目录 */
function getCatalog() {
  loading.value = true
  builtinToolApi
    .catalog()
    .then((response) => {
      tools.value = response.data || []
    })
    .catch(() => {
      // 错误已由请求层提示，继续走到 finally 复位 loading
    })
    .finally(() => {
      loading.value = false
    })
}

getCatalog()
</script>

<style scoped lang="scss">
.tool-intro {
  margin-bottom: 16px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.tool-group {
  padding: 4px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.tool-group:last-child {
  border-bottom: none;
}

.tool-group-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 -8px;
  padding: 10px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s ease;
}

.tool-group-head:hover {
  background: var(--el-fill-color-light);
}

.tool-group-arrow {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--el-text-color-secondary);
  transition: transform 0.15s ease;
}

.tool-group-arrow.expanded {
  transform: rotate(90deg);
}

.tool-group-main {
  flex: 1;
  min-width: 0;
}

.tool-group-detail {
  margin-top: 12px;
}

.tool-group-title-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.tool-group-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.tool-group-count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.tool-group-desc {
  margin-top: 4px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.tool-name {
  color: var(--el-text-color-primary);
}

.tool-desc {
  margin-top: 2px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.tool-id {
  font-family: var(--el-font-family-mono, monospace);
  font-size: 12px;
  color: var(--el-text-color-regular);
}
</style>
