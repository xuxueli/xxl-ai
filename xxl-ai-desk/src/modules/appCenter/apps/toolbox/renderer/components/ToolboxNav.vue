<script setup lang="ts">
/*
 * 工具箱左侧导航：搜索、分组列表与本地执行提示。
 * @author xuxueli 2026-11-29
 */
import { computed, ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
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
  /* 与左侧栏子菜单标题保持同一间距 */
  padding: 10px 16px 12px;
}

/* 与左侧栏子菜单标题保持同一字号与行高 */
.toolbox-nav-title {
  margin: 0;
  color: var(--desk-text);
  font-size: var(--desk-font-lg);
  font-weight: 600;
  line-height: 32px;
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
  /* 与左侧栏子菜单列表左右内边距保持一致 */
  padding: 0 10px 12px;
}

.toolbox-nav-group + .toolbox-nav-group {
  margin-top: 14px;
}

/* 与会话模块「项目」分组标题保持同一字体 */
.toolbox-nav-group-title {
  padding: 0 6px 5px;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
}

.toolbox-nav-item {
  width: 100%;
  /* 与左侧栏子菜单项保持同一行高与左对齐 */
  height: 36px;
  padding: 0 6px;
  margin-bottom: 2px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-family: inherit;
  font-size: var(--desk-font-base);
  font-weight: 400;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  text-align: left;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.toolbox-nav-item:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.toolbox-nav-item.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
}

.toolbox-nav-icon {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  /* 图标左对齐，与分组标题 / 顶部标题文案齐平 */
  justify-content: flex-start;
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

</style>
