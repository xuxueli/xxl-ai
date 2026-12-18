<script setup lang="ts">
/*
 * 工具箱左侧导航：搜索、分组列表与本地执行提示。
 * @author xuxueli 2026-11-29
 */
import { computed, ref } from 'vue'
import { Search, Lock } from '@element-plus/icons-vue'
import { t } from '@modules/common/renderer/i18n'
import { TOOL_GROUPS, TOOLBOX_TOOLS, type ToolboxTool } from '../config/tools'

const props = defineProps<{
  /* 当前工具 ID */
  activeId: string
}>()

const emit = defineEmits<{
  select: [id: string]
}>()

/* 搜索关键词 */
const keyword = ref('')

/* 按分组过滤：标题与说明均参与匹配 */
const groups = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return TOOL_GROUPS.map((group) => ({
    key: group,
    label: t(`toolbox.group.${group}`),
    tools: TOOLBOX_TOOLS.filter(
      (tool) =>
        tool.group === group &&
        (!query ||
          t(tool.titleKey).toLowerCase().includes(query) ||
          t(tool.descKey).toLowerCase().includes(query))
    )
  })).filter((group) => group.tools.length > 0)
})

/* 是否有匹配结果 */
const hasResult = computed(() => groups.value.length > 0)

/* 选中工具 */
function select(tool: ToolboxTool): void {
  if (tool.id !== props.activeId) {
    emit('select', tool.id)
  }
}
</script>

<template>
  <aside class="toolbox-nav">
    <header class="toolbox-nav-head">
      <h1 class="toolbox-nav-title">{{ t('toolbox.title') }}</h1>
      <p class="toolbox-nav-subtitle">{{ t('toolbox.subtitle') }}</p>
    </header>

    <div class="toolbox-nav-search">
      <el-input
        v-model="keyword"
        class="toolbox-nav-search-input"
        clearable
        :placeholder="t('toolbox.searchPlaceholder')"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
    </div>

    <div class="toolbox-nav-body">
      <div v-for="group in groups" :key="group.key" class="toolbox-nav-group">
        <div class="toolbox-nav-group-title">{{ group.label }}</div>
        <button
          v-for="tool in group.tools"
          :key="tool.id"
          class="toolbox-nav-item"
          :class="{ active: tool.id === activeId }"
          type="button"
          @click="select(tool)"
        >
          <span class="toolbox-nav-icon">
            <el-icon><component :is="tool.icon" /></el-icon>
          </span>
          <span class="toolbox-nav-label">{{ t(tool.titleKey) }}</span>
        </button>
      </div>
      <div v-if="!hasResult" class="toolbox-nav-empty">{{ t('toolbox.emptySearch') }}</div>
    </div>

    <footer class="toolbox-nav-foot">
      <el-icon><Lock /></el-icon>
      <span>{{ t('toolbox.localOnly') }}</span>
    </footer>
  </aside>
</template>

<style scoped lang="scss">
.toolbox-nav {
  flex-shrink: 0;
  /* 与会话左侧栏默认宽度（240px）保持一致 */
  width: var(--desk-sidebar-width);
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--desk-border);
  background: var(--desk-surface-sidebar);
}

.toolbox-nav-head {
  padding: 16px 16px 10px;
}

.toolbox-nav-title {
  margin: 0;
  color: var(--desk-text);
  font-size: var(--desk-font-md);
  font-weight: 600;
  line-height: 1.4;
}

.toolbox-nav-subtitle {
  margin: 3px 0 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-2xs);
  line-height: 1.5;
}

.toolbox-nav-search {
  padding: 0 12px 8px;
}

/* 搜索框对齐面板密度：28px 高、6px 圆角、12px 字号 */
.toolbox-nav-search-input :deep(.el-input__wrapper) {
  height: var(--desk-control-sm);
  min-height: var(--desk-control-sm);
  padding: 0 8px;
  border-radius: var(--desk-radius-sm);
  background: var(--desk-surface-elevated);
  box-shadow: 0 0 0 1px var(--desk-border) inset;
}

.toolbox-nav-search-input :deep(.el-input__inner) {
  font-size: var(--desk-font-xs);
}

.toolbox-nav-search-input :deep(.el-input__prefix) {
  color: var(--desk-text-tertiary);
}

.toolbox-nav-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 2px 8px 12px;
}

.toolbox-nav-group + .toolbox-nav-group {
  margin-top: 14px;
}

.toolbox-nav-group-title {
  padding: 0 8px 5px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.toolbox-nav-item {
  width: 100%;
  height: 32px;
  padding: 0 8px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  text-align: left;
  transition:
    background var(--desk-motion-fast) ease,
    color var(--desk-motion-fast) ease;
}

.toolbox-nav-item:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.toolbox-nav-item.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
  font-weight: 600;
}

.toolbox-nav-icon {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--desk-font-md);
}

.toolbox-nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toolbox-nav-empty {
  padding: 20px 10px;
  text-align: center;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.toolbox-nav-foot {
  flex-shrink: 0;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 5px;
  border-top: 1px solid var(--desk-border);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-2xs);
}
</style>
