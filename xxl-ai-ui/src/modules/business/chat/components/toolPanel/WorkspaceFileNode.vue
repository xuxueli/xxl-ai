<!--
  工作区文件树节点：目录点击展开 / 收起，文件点击选中，右键或移动端「更多」按钮交给上层展示操作菜单。
-->
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import type { WorkspaceFileEntry } from '../../types'

defineOptions({ name: 'WorkspaceFileNode' })

const props = defineProps<{
  entry: WorkspaceFileEntry
  depth: number
  childrenMap: Record<string, WorkspaceFileEntry[]>
  expandedMap: Record<string, boolean>
  loadingMap: Record<string, boolean>
  selectedPath: string
}>()
const emit = defineEmits<{
  select: [entry: WorkspaceFileEntry]
  toggle: [entry: WorkspaceFileEntry]
  context: [entry: WorkspaceFileEntry, x: number, y: number]
}>()

/** 已加载子项 */
const children = computed(() => props.childrenMap[props.entry.path] ?? [])
/** 是否展开 */
const expanded = computed(() => Boolean(props.expandedMap[props.entry.path]))

/** 点击行：目录切换展开，文件触发选中 */
function onClick(): void {
  if (props.entry.isDir) {
    emit('toggle', props.entry)
  } else {
    emit('select', props.entry)
  }
}

/** 右键：阻止系统菜单，携带鼠标视口坐标交给上层定位 */
function onContextMenu(event: MouseEvent): void {
  emit('context', props.entry, event.clientX, event.clientY)
}

/** 子节点右键事件上抛 */
function onChildContext(entry: WorkspaceFileEntry, x: number, y: number): void {
  emit('context', entry, x, y)
}

/** 移动端「更多」按钮：按按钮位置打开同一操作菜单 */
function onMoreClick(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('context', props.entry, rect.left, rect.bottom + 4)
}
</script>

<template>
  <div class="tree-node">
    <div class="tree-item">
      <button
        class="tree-row"
        :class="{ selected: entry.path === selectedPath }"
        :style="{ paddingLeft: `${8 + depth * 13}px` }"
        :title="entry.path"
        @click="onClick"
        @contextmenu.prevent.stop="onContextMenu"
      >
        <el-icon v-if="entry.isDir" class="tree-caret" :class="{ open: expanded }">
          <CaretRight />
        </el-icon>
        <span v-else class="tree-caret is-placeholder"></span>
        <el-icon class="tree-icon">
          <FolderOpened v-if="entry.isDir && expanded" />
          <Folder v-else-if="entry.isDir" />
          <Document v-else />
        </el-icon>
        <span class="tree-name">{{ entry.name }}</span>
        <el-icon v-if="loadingMap[entry.path]" class="tree-loading spin"><Loading /></el-icon>
      </button>
      <!-- 移动端操作入口：桌面端由 CSS 隐藏，复用右键菜单 -->
      <button type="button" class="tree-more" :title="t('common.more')" @click.stop="onMoreClick">
        <el-icon><MoreFilled /></el-icon>
      </button>
    </div>

    <div v-if="entry.isDir && expanded && children.length" class="tree-children">
      <WorkspaceFileNode
        v-for="child in children"
        :key="child.path"
        :entry="child"
        :depth="depth + 1"
        :children-map="childrenMap"
        :expanded-map="expandedMap"
        :loading-map="loadingMap"
        :selected-path="selectedPath"
        @select="emit('select', $event)"
        @toggle="emit('toggle', $event)"
        @context="onChildContext"
      />
    </div>
  </div>
</template>

<style scoped>
.tree-item {
  display: flex;
  align-items: center;
  gap: 2px;
}

.tree-row {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 5px;
  width: 100%;
  padding: 4px 8px 4px 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.tree-row:hover {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}

.tree-row.selected {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.tree-caret {
  flex-shrink: 0;
  width: 14px;
  font-size: 14px;
  color: var(--el-text-color-placeholder);
  transition: transform 0.15s ease;
}

.tree-caret.open {
  transform: rotate(90deg);
}

.tree-caret.is-placeholder {
  display: inline-block;
}

.tree-icon {
  flex-shrink: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
}

.tree-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-more {
  display: none;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  cursor: pointer;
}

.tree-more:active {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-regular);
}

/* 移动端（窄屏或触屏）：显示操作入口，替代不可用的右键菜单 */
@media (max-width: 992px), (hover: none) {
  .tree-more {
    display: inline-flex;
  }
}

.tree-loading {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
}

.spin {
  animation: tree-spin 1s linear infinite;
}

@keyframes tree-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
