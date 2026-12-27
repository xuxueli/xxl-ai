<!--
  文件 Tab：左侧工作区文件树 + 右侧只读预览；目录懒加载，文件选中后按类型取内容；
  文件树支持右键复制相对路径、删除文件或目录，移动端通过节点「更多」按钮打开同一菜单。
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'
import { chatApi } from '../../api'
import { downloadChatFile } from '../../utils/file'
import { copyText } from '@/utils/clipboard'
import { fileKindOf, formatFileSize, isImageName, isTextName } from '@/utils/fileTypes'
import modal from '@/utils/modal'
import WorkspaceFileNode from './WorkspaceFileNode.vue'
import WorkspaceFileViewer from './WorkspaceFileViewer.vue'
import type { WorkspaceFileContent, WorkspaceFileEntry } from '../../types'

/** 文本预览上限：超出时用 Range 只取前段，避免整段文件进内存 */
const TEXT_PREVIEW_MAX_BYTES = 10 * 1024 * 1024
/** 浏览器可直接打开的预览类型：其余类型提示下载 */
const PREVIEWABLE_KINDS = new Set(['image', 'audio', 'video', 'pdf', 'text', 'markdown'])

const props = defineProps<{
  uuid: string
  visitorId: string
  /** 文件 Tab 是否处于打开状态：打开时每 3s 静默刷新，隐藏时停止 */
  active?: boolean
  /** 上传成功后由父级递增，触发文件树刷新 */
  refreshToken?: number
}>()

/** 文件树宽度与折叠态 */
const TREE_WIDTH_KEY = 'xxl-ai-chat-file-tree-width'
const TREE_DEFAULT_WIDTH = 240
const TREE_MIN_WIDTH = 160
const TREE_MAX_WIDTH = 420
const savedWidth = Number(localStorage.getItem(TREE_WIDTH_KEY))
const treeWidth = ref(Number.isFinite(savedWidth) && savedWidth > 0 ? savedWidth : TREE_DEFAULT_WIDTH)
/** 文件树默认展开：打开文件工具时始终展示，不持久化折叠态 */
const treeCollapsed = ref(false)

/** 工具栏：相对路径面包屑 */
const breadcrumb = computed(() => {
  const segments = selected.value?.path ? selected.value.path.split('/') : []
  return [t('business.chat.toolPanel.workspaceRoot'), ...segments]
})

/** 工具栏：当前文件体积 */
const selectedSize = computed(() => (selected.value ? formatFileSize(selected.value.size) : ''))

/** 显示 / 折叠文件树 */
function toggleTree(): void {
  treeCollapsed.value = !treeCollapsed.value
}

/** 新页面打开当前文件：浏览器可预览的直接打开，其余提示下载 */
function openInNewPage(): void {
  if (!selected.value) return
  const kind = fileKindOf(selected.value.name)
  if (!PREVIEWABLE_KINDS.has(kind)) {
    modal.msgWarning(t('business.chat.toolPanel.unsupportedPreview', [kind]))
    return
  }
  const url = chatApi.workspaceFileUrl(props.uuid, props.visitorId, selected.value.path)
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** 下载当前文件：任何类型都下载文件 */
function downloadSelected(): void {
  if (!selected.value) return
  const url = chatApi.workspaceFileUrl(props.uuid, props.visitorId, selected.value.path)
  void downloadChatFile(url, selected.value.name)
}

/** 复制工作区相对路径并提示结果；closeMenu 用于右键菜单项点击后先收起菜单 */
async function copyPath(path: string, closeMenu = false): Promise<void> {
  if (closeMenu) closeContextMenu()
  const copied = await copyText(path)
  if (copied) {
    modal.msgSuccess(t('business.chat.copySuccess'))
  } else {
    modal.msgError(t('business.chat.copyFailed'))
  }
}

/** 快捷键复制：Cmd/Ctrl + C 复制右键目标或选中文件的工作区相对路径，输入框与文本选区交回浏览器 */
function handleKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
  if (event.key.toLowerCase() !== 'c') return
  const target = event.target
  if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]')) return
  // 存在文本选区时保留浏览器默认复制行为
  if (window.getSelection()?.toString()) return
  const path = contextMenu.value.visible && contextMenu.value.entry
    ? contextMenu.value.entry.path
    : selected.value?.path
  if (!path) return
  event.preventDefault()
  void copyPath(path, contextMenu.value.visible)
}

/** 根目录与子目录缓存 */
const rootEntries = ref<WorkspaceFileEntry[]>([])
const childrenMap = ref<Record<string, WorkspaceFileEntry[]>>({})
const expandedMap = ref<Record<string, boolean>>({})
const loadingMap = ref<Record<string, boolean>>({})
const rootLoading = ref(false)

/** 当前选中文件与内容 */
const selected = ref<WorkspaceFileEntry>()
const content = ref<WorkspaceFileContent>()
const contentLoading = ref(false)
const contentError = ref('')
/** 非文本预览版本号：定时刷新时让图片等重新加载 */
const previewVersion = ref(0)
/** 当前图片所在目录的同级图片：供放大预览左右切换 */
const imageEntries = ref<WorkspaceFileEntry[]>([])
const imagePaths = computed(() => imageEntries.value.map((entry) => entry.path))

/** 右键菜单：目标节点与鼠标位置 */
const contextMenu = ref<{ visible: boolean; x: number; y: number; entry?: WorkspaceFileEntry }>({
  visible: false,
  x: 0,
  y: 0
})
/** 右键菜单估算尺寸：用于贴近视口边缘时向内收拢 */
const CONTEXT_MENU_WIDTH = 176
const CONTEXT_MENU_HEIGHT = 74
/** 当前平台复制快捷键文案（macOS 用 ⌘C，其余用 Ctrl+C） */
const copyShortcut = /Mac|iPhone|iPad|iPod/i.test(navigator.platform) ? '⌘C' : 'Ctrl+C'

/** 文件 Tab 定时刷新：仅文件 Tab 打开时运行，隐藏 / 卸载即停止 */
const POLL_INTERVAL_MILLIS = 3000
let pollTimer: number | undefined
let polling = false

/** 拖拽文件树宽度 */
let resizing = false
let startX = 0
let startWidth = 0

/** 加载根目录 */
async function loadRoot(): Promise<void> {
  if (!props.uuid || !props.visitorId) return
  rootLoading.value = true
  try {
    const response = await chatApi.listWorkspaceFiles(props.uuid, props.visitorId, '')
    rootEntries.value = response.data
  } catch {
    rootEntries.value = []
  } finally {
    rootLoading.value = false
  }
}

/** 加载指定目录的子项 */
async function loadDir(entry: WorkspaceFileEntry): Promise<void> {
  if (loadingMap.value[entry.path]) return
  loadingMap.value = { ...loadingMap.value, [entry.path]: true }
  try {
    const response = await chatApi.listWorkspaceFiles(props.uuid, props.visitorId, entry.path)
    childrenMap.value = { ...childrenMap.value, [entry.path]: response.data }
  } catch {
    childrenMap.value = { ...childrenMap.value, [entry.path]: [] }
  } finally {
    const next = { ...loadingMap.value }
    delete next[entry.path]
    loadingMap.value = next
  }
}

/** 展开 / 收起目录：首次展开时懒加载 */
async function toggleDir(entry: WorkspaceFileEntry): Promise<void> {
  if (expandedMap.value[entry.path]) {
    expandedMap.value = { ...expandedMap.value, [entry.path]: false }
    return
  }
  expandedMap.value = { ...expandedMap.value, [entry.path]: true }
  if (!childrenMap.value[entry.path]) {
    await loadDir(entry)
  }
}

/** 读取文本内容：超过上限时带 Range 只取前段，返回查看器所需结构 */
async function loadTextContent(entry: WorkspaceFileEntry): Promise<WorkspaceFileContent> {
  const url = chatApi.workspaceFileUrl(props.uuid, props.visitorId, entry.path)
  const truncated = entry.size > TEXT_PREVIEW_MAX_BYTES
  const response = await fetch(url, {
    cache: 'no-store',
    headers: truncated ? { Range: `bytes=0-${TEXT_PREVIEW_MAX_BYTES - 1}` } : undefined
  })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return {
    name: entry.name,
    path: entry.path,
    size: entry.size,
    content: await response.text(),
    truncated,
    binary: false
  }
}

/** 选中文件：文本 / Markdown 读取内容，其他类型由查看器直接展示或下载 */
async function selectFile(entry: WorkspaceFileEntry): Promise<void> {
  selected.value = entry
  content.value = undefined
  contentError.value = ''
  if (!isTextName(entry.name)) return
  contentLoading.value = true
  try {
    content.value = await loadTextContent(entry)
  } catch {
    contentError.value = t('business.chat.toolPanel.loadFail')
  } finally {
    contentLoading.value = false
  }
}

/** 图片放大预览内左右切换：仅替换当前选中文件，避免弹层闪烁 */
function onSwitchImage(path: string): void {
  const entry = imageEntries.value.find((item) => item.path === path)
  if (!entry) return
  void selectFile(entry)
}

/** 静默刷新：保留展开态与选中态，更新根目录、已展开目录与当前文件内容 */
async function silentRefresh(): Promise<void> {
  if (polling || props.active === false || !props.uuid || !props.visitorId) return
  polling = true
  try {
    const expandedPaths = Object.keys(expandedMap.value).filter((path) => expandedMap.value[path])
    const rootResponse = await chatApi.listWorkspaceFiles(props.uuid, props.visitorId, '')
    const childResults = await Promise.all(
      expandedPaths.map(async (path) => {
        try {
          const response = await chatApi.listWorkspaceFiles(props.uuid, props.visitorId, path)
          return { path, entries: response.data }
        } catch {
          return { path, entries: [] }
        }
      })
    )
    rootEntries.value = rootResponse.data
    const nextChildren = { ...childrenMap.value }
    for (const result of childResults) {
      nextChildren[result.path] = result.entries
    }
    childrenMap.value = nextChildren

    if (!selected.value) return
    const current = selected.value
    const latest = rootEntries.value.find((entry) => entry.path === current.path)
      ?? Object.values(nextChildren).flat().find((entry) => entry.path === current.path)
    if (!latest) {
      selected.value = undefined
      content.value = undefined
      contentError.value = ''
      return
    }
    // 更新体积等元信息；非文本仅在文件变化时递增版本号，避免音视频播放被定时刷新打断
    const changed = latest.size !== current.size
    selected.value = latest
    if (isTextName(current.name)) {
      try {
        const loaded = await loadTextContent(latest)
        // 读取期间切换了文件：丢弃过期响应
        if (selected.value?.path === current.path) {
          content.value = loaded
          contentError.value = ''
        }
      } catch {
        if (selected.value?.path === current.path) {
          selected.value = undefined
          content.value = undefined
          contentError.value = ''
        }
      }
    } else if (changed) {
      previewVersion.value++
    }
  } catch {
    // 定时刷新失败保持当前视图，等待下一轮
  } finally {
    polling = false
  }
}

/** 启动 / 停止文件 Tab 定时刷新 */
function startPolling(): void {
  stopPolling()
  if (props.active === false) return
  void silentRefresh()
  pollTimer = window.setInterval(() => {
    void silentRefresh()
  }, POLL_INTERVAL_MILLIS)
}

function stopPolling(): void {
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer)
    pollTimer = undefined
  }
}

/** 打开右键菜单：贴近鼠标并按视口收拢，避免超出屏幕 */
function openContextMenu(entry: WorkspaceFileEntry, x: number, y: number): void {
  contextMenu.value = {
    visible: true,
    entry,
    x: Math.max(4, Math.min(x, window.innerWidth - CONTEXT_MENU_WIDTH - 4)),
    y: Math.max(4, Math.min(y, window.innerHeight - CONTEXT_MENU_HEIGHT - 4))
  }
}

/** 关闭右键菜单 */
function closeContextMenu(): void {
  contextMenu.value = { ...contextMenu.value, visible: false }
}

/** Esc 关闭右键菜单 */
function handleContextKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeContextMenu()
}

/** 删除后同步清理树缓存：移除节点自身与其子目录缓存，并清空受影响的选中项 */
function removeFromTree(entry: WorkspaceFileEntry): void {
  const separator = entry.path.lastIndexOf('/')
  const parentPath = separator >= 0 ? entry.path.slice(0, separator) : ''
  if (parentPath) {
    childrenMap.value = {
      ...childrenMap.value,
      [parentPath]: (childrenMap.value[parentPath] ?? []).filter((item) => item.path !== entry.path)
    }
  } else {
    rootEntries.value = rootEntries.value.filter((item) => item.path !== entry.path)
  }

  const nextChildren = { ...childrenMap.value }
  const nextExpanded = { ...expandedMap.value }
  const nextLoading = { ...loadingMap.value }
  for (const path of Object.keys(nextChildren)) {
    if (path === entry.path || path.startsWith(`${entry.path}/`)) delete nextChildren[path]
  }
  for (const path of Object.keys(nextExpanded)) {
    if (path === entry.path || path.startsWith(`${entry.path}/`)) delete nextExpanded[path]
  }
  for (const path of Object.keys(nextLoading)) {
    if (path === entry.path || path.startsWith(`${entry.path}/`)) delete nextLoading[path]
  }
  childrenMap.value = nextChildren
  expandedMap.value = nextExpanded
  loadingMap.value = nextLoading

  if (selected.value?.path === entry.path || selected.value?.path.startsWith(`${entry.path}/`)) {
    selected.value = undefined
    content.value = undefined
    contentError.value = ''
  }
}

/** 右键复制当前目标的工作区相对路径 */
async function copyEntryPath(): Promise<void> {
  const entry = contextMenu.value.entry
  if (!entry) return
  await copyPath(entry.path, true)
}

/** 右键删除文件或目录：二次确认后调用接口，成功后同步清理文件树 */
async function removeEntry(): Promise<void> {
  const entry = contextMenu.value.entry
  if (!entry) return
  closeContextMenu()
  const confirmText = entry.isDir
    ? t('business.chat.toolPanel.deleteDirConfirm', [entry.name])
    : t('business.chat.toolPanel.deleteFileConfirm', [entry.name])
  try {
    await modal.confirm(confirmText)
  } catch {
    return
  }
  try {
    await chatApi.deleteFile(props.uuid, props.visitorId, entry.path)
    removeFromTree(entry)
    modal.msgSuccess(t('common.deleteSuccess'))
  } catch {
    modal.msgError(t('business.chat.toolPanel.deleteFail'))
  }
}

/** 刷新：清空展开态与选中态后重新加载根目录 */
async function refresh(): Promise<void> {
  childrenMap.value = {}
  expandedMap.value = {}
  selected.value = undefined
  content.value = undefined
  contentError.value = ''
  await loadRoot()
}

/** 拖拽调整文件树宽度 */
function startResize(event: MouseEvent): void {
  resizing = true
  startX = event.clientX
  startWidth = treeWidth.value
  document.addEventListener('mousemove', handleResize)
  document.addEventListener('mouseup', stopResize)
  event.preventDefault()
}

function handleResize(event: MouseEvent): void {
  if (!resizing) return
  const next = Math.min(TREE_MAX_WIDTH, Math.max(TREE_MIN_WIDTH, startWidth + event.clientX - startX))
  treeWidth.value = next
}

function stopResize(): void {
  if (!resizing) return
  resizing = false
  localStorage.setItem(TREE_WIDTH_KEY, String(treeWidth.value))
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
}

/** 双击间隔条：文件树宽度还原为默认值 */
function resetTreeWidth(): void {
  treeWidth.value = TREE_DEFAULT_WIDTH
  localStorage.setItem(TREE_WIDTH_KEY, String(TREE_DEFAULT_WIDTH))
}

/** 当前图片所在目录的同级图片：供放大预览左右切换 */
let imageListSeq = 0
watch(
  [
    () => {
      if (!selected.value) return ''
      const separator = selected.value.path.lastIndexOf('/')
      return separator >= 0 ? selected.value.path.slice(0, separator) : ''
    },
    () => Boolean(selected.value && isImageName(selected.value.name))
  ],
  async ([dir, isImage]) => {
    const seq = ++imageListSeq
    imageEntries.value = []
    if (!isImage || !props.uuid || !props.visitorId) {
      return
    }
    try {
      const response = await chatApi.listWorkspaceFiles(props.uuid, props.visitorId, dir)
      // 快速切换目录时丢弃过期响应
      if (seq !== imageListSeq) return
      imageEntries.value = response.data.filter((entry) => !entry.isDir && isImageName(entry.name))
    } catch {
      if (seq === imageListSeq) imageEntries.value = []
    }
  }
)

/** 上传成功后刷新文件树 */
watch(() => props.refreshToken, () => {
  void refresh()
})

/** 工作区就绪 / 文件 Tab 打开时启动 3s 刷新与复制快捷键，切到其它 Tab / 卸载时停止 */
watch(
  () => [props.uuid, props.visitorId, props.active] as const,
  ([uuid, visitorId, active]) => {
    if (active === false) {
      stopPolling()
      document.removeEventListener('keydown', handleKeydown)
      return
    }
    if (uuid && visitorId) startPolling()
    document.addEventListener('keydown', handleKeydown)
  },
  { immediate: true }
)

/** 点击空白 / Esc / 滚动时关闭右键菜单 */
document.addEventListener('click', closeContextMenu)
document.addEventListener('keydown', handleContextKeydown)
window.addEventListener('scroll', closeContextMenu, true)

onBeforeUnmount(() => {
  stopPolling()
  document.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('keydown', handleContextKeydown)
  document.removeEventListener('click', closeContextMenu)
  window.removeEventListener('scroll', closeContextMenu, true)
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
})
</script>

<template>
  <div class="file-panel">
    <!-- 文件工具栏：文件树开关 | 相对路径 | 体积 / 新页面打开 / 下载 -->
    <div class="file-toolbar">
      <button
        type="button"
        class="toolbar-icon"
        :class="{ active: treeCollapsed }"
        :title="t(treeCollapsed ? 'business.chat.toolPanel.showTree' : 'business.chat.toolPanel.hideTree')"
        @click="toggleTree"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path d="M9 3v18" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path
            v-if="treeCollapsed"
            d="m16 15-3-3 3-3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            v-else
            d="m14 9 3 3-3 3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <span class="toolbar-divider" />
      <div class="toolbar-path" :title="selected?.path ?? ''">
        <template v-for="(segment, index) in breadcrumb" :key="`${index}-${segment}`">
          <span class="toolbar-path-segment">{{ segment }}</span>
          <span v-if="index < breadcrumb.length - 1" class="toolbar-path-sep">›</span>
        </template>
      </div>
      <span class="toolbar-divider" />
      <div class="toolbar-actions">
        <span v-if="selectedSize" class="toolbar-size">{{ selectedSize }}</span>
        <button
          type="button"
          class="toolbar-icon"
          :disabled="!selected"
          :title="t('business.chat.toolPanel.openNewPage')"
          @click="openInNewPage"
        >
          <el-icon><TopRight /></el-icon>
        </button>
        <button
          type="button"
          class="toolbar-icon"
          :disabled="!selected"
          :title="t('common.download')"
          @click="downloadSelected"
        >
          <el-icon><Download /></el-icon>
        </button>
      </div>
    </div>

    <div class="file-body">
      <div v-show="!treeCollapsed" class="file-tree" :style="{ width: `${treeWidth}px` }">
        <div v-loading="rootLoading" class="file-tree-body">
          <WorkspaceFileNode
            v-for="entry in rootEntries"
            :key="entry.path"
            :entry="entry"
            :depth="0"
            :children-map="childrenMap"
            :expanded-map="expandedMap"
            :loading-map="loadingMap"
            :selected-path="selected?.path ?? ''"
            @select="selectFile"
            @toggle="toggleDir"
            @context="openContextMenu"
          />
          <div v-if="!rootLoading && rootEntries.length === 0" class="file-tree-empty">
            {{ t('business.chat.toolPanel.emptyTree') }}
          </div>
        </div>
      </div>

      <div
        v-show="!treeCollapsed"
        class="tree-resizer"
        :title="t('business.chat.toolPanel.resetTreeWidth')"
        @mousedown="startResize"
        @dblclick="resetTreeWidth"
      />

      <WorkspaceFileViewer
        :uuid="uuid"
        :visitor-id="visitorId"
        :file="selected"
        :content="content"
        :loading="contentLoading"
        :error="contentError"
        :version="previewVersion"
        :image-paths="imagePaths"
        @switch-image="onSwitchImage"
      />
    </div>

    <!-- 右键菜单：跟随鼠标位置，复制相对路径 / 删除当前文件或目录 -->
    <Teleport to="body">
      <div
        v-if="contextMenu.visible"
        class="file-context-menu"
        :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
        @click.stop
        @contextmenu.prevent
      >
        <button type="button" class="file-context-item" @click="copyEntryPath">
          <el-icon><CopyDocument /></el-icon>
          <span>{{ t('common.copy') }}</span>
          <span class="file-context-shortcut">{{ copyShortcut }}</span>
        </button>
        <button type="button" class="file-context-item danger" @click="removeEntry">
          <el-icon><Delete /></el-icon>
          <span>{{ t('common.delete') }}</span>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.file-panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* 文件工具栏：占据文件 Tab 整行 */
.file-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-width: 0;
  height: 36px;
  padding: 0 8px;
  overflow: hidden;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
}

.toolbar-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 14px;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.toolbar-icon svg {
  width: 15px;
  height: 15px;
}

.toolbar-icon:hover:not(:disabled) {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}

/* 文件树折叠时：图标加浅色背景，表示当前处于收起状态 */
.toolbar-icon.active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.toolbar-icon:disabled {
  color: var(--el-text-color-placeholder);
  cursor: not-allowed;
}

.toolbar-divider {
  width: 1px;
  height: 16px;
  flex-shrink: 0;
  background: var(--el-border-color-lighter);
}

.toolbar-path {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  color: var(--el-text-color-regular);
  font-size: 13px;
  white-space: nowrap;
}

.toolbar-path-segment {
  min-width: 0;
  flex-shrink: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}

.toolbar-path-sep {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.toolbar-size {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}

.file-body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.file-tree {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  min-width: 160px;
  border-right: 1px solid var(--el-border-color-lighter);
}

.file-tree-body {
  flex: 1;
  min-height: 0;
  padding: 4px;
  overflow: auto;
}

.file-tree-empty {
  padding: 24px 8px;
  color: var(--el-text-color-placeholder);
  font-size: 13px;
  text-align: center;
}

.tree-resizer {
  width: 4px;
  flex-shrink: 0;
  cursor: col-resize;
  background: transparent;
  transition: background 0.15s ease;
}

.tree-resizer:hover {
  background: var(--el-color-primary-light-7);
}

/* 移动端无键盘快捷键，隐藏菜单里的快捷键提示 */
@media (max-width: 992px), (hover: none) {
  .file-context-shortcut {
    display: none;
  }
}

/* 右键菜单：固定定位跟随鼠标，层级高于面板与弹层内容 */
.file-context-menu {
  position: fixed;
  z-index: 4000;
  min-width: 176px;
  padding: 4px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-bg-color-overlay);
  box-shadow: var(--el-box-shadow-light);
}

.file-context-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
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

.file-context-item:hover {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}

.file-context-shortcut {
  margin-left: auto;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}

.file-context-item.danger {
  color: var(--el-color-danger);
}

.file-context-item.danger:hover {
  background: var(--el-fill-color-light);
  color: var(--el-color-danger);
}

/* 移动端：文件树滚动到底不带动页面滚动穿透 */
@media (max-width: 992px) {
  .file-tree-body {
    overscroll-behavior: contain;
  }
}
</style>
