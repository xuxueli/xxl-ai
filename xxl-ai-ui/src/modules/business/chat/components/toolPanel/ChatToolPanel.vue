<!--
  会话工具面板：顶部 Tab（文件 / 会话观测），文件 Tab 左树右预览，会话观测展示统计指标。
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'
import WorkspaceFilePanel from './WorkspaceFilePanel.vue'
import SessionObservationPanel from './SessionObservationPanel.vue'

const props = defineProps<{
  uuid: string
  visitorId: string
  sessionId?: number
  refreshToken?: number
}>()

type ToolTab = 'files' | 'observation'

/** 面板宽度：0 表示默认 50%，拖拽后按像素记忆；最小 320、最大视口 60% */
const WIDTH_KEY = 'xxl-ai-chat-tool-panel-width-v2'
const MIN_WIDTH = 320
const savedWidth = Number(localStorage.getItem(WIDTH_KEY))
const panelWidth = ref(Number.isFinite(savedWidth) && savedWidth > 0 ? savedWidth : 0)
const panelRef = ref<HTMLElement>()
/** 放大模式：面板占满对话工作区 */
const focus = ref(false)
const activeTab = ref<ToolTab>((localStorage.getItem('xxl-ai-chat-tool-panel-tab') === 'observation' ? 'observation' : 'files'))

/** 0 宽度交由 CSS 按 50% 布局 */
const panelStyle = computed(() => (panelWidth.value > 0 ? { width: `${panelWidth.value}px` } : undefined))

/** 拖拽状态 */
let resizing = false
let startX = 0
let startWidth = 0

/** 切换 Tab 并记忆 */
function selectTab(tab: ToolTab): void {
  activeTab.value = tab
  localStorage.setItem('xxl-ai-chat-tool-panel-tab', tab)
}

/** 左边缘拖拽：向左拖增大宽度 */
function startResize(event: MouseEvent): void {
  resizing = true
  startX = event.clientX
  startWidth = panelRef.value?.offsetWidth ?? 0
  document.addEventListener('mousemove', handleResize)
  document.addEventListener('mouseup', stopResize)
  event.preventDefault()
}

function handleResize(event: MouseEvent): void {
  if (!resizing) return
  const max = Math.round(window.innerWidth * 0.6)
  panelWidth.value = Math.min(max, Math.max(MIN_WIDTH, startWidth + startX - event.clientX))
}

function stopResize(): void {
  if (!resizing) return
  resizing = false
  localStorage.setItem(WIDTH_KEY, String(panelWidth.value))
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
}

/** 双击间隔栏：宽度还原为 50% */
function resetWidth(): void {
  panelWidth.value = 0
  localStorage.removeItem(WIDTH_KEY)
}

/** 放大 / 还原工具面板 */
function toggleFocus(): void {
  focus.value = !focus.value
}

onBeforeUnmount(() => {
  document.removeEventListener('mousemove', handleResize)
  document.removeEventListener('mouseup', stopResize)
})
</script>

<template>
  <aside ref="panelRef" class="tool-panel" :class="{ 'is-focus': focus }" :style="panelStyle">
    <div
      class="tool-resizer"
      :title="t('business.chat.toolPanel.resetWidth')"
      @mousedown="startResize"
      @dblclick="resetWidth"
    />

    <div class="tool-header">
      <div class="tool-tabs">
        <button class="tool-tab" :class="{ active: activeTab === 'files' }" @click="selectTab('files')">
          <el-icon><Folder /></el-icon>
          <span>{{ t('business.chat.toolPanel.files') }}</span>
        </button>
        <button class="tool-tab" :class="{ active: activeTab === 'observation' }" @click="selectTab('observation')">
          <el-icon><Document /></el-icon>
          <span>{{ t('business.chat.toolPanel.observation') }}</span>
        </button>
      </div>
      <div class="tool-actions">
        <el-button
          text
          circle
          size="small"
          :title="focus ? t('business.chat.toolPanel.restore') : t('business.chat.toolPanel.maximize')"
          @click="toggleFocus"
        >
          <el-icon><ScaleToOriginal v-if="focus" /><FullScreen v-else /></el-icon>
        </el-button>
      </div>
    </div>

    <div class="tool-body">
      <WorkspaceFilePanel
        v-show="activeTab === 'files'"
        :uuid="uuid"
        :visitor-id="visitorId"
        :active="activeTab === 'files'"
        :refresh-token="refreshToken"
      />
      <SessionObservationPanel
        v-show="activeTab === 'observation'"
        :session-id="sessionId"
        :active="activeTab === 'observation'"
      />
    </div>
  </aside>
</template>

<style scoped>
.tool-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 50%;
  height: 100%;
  min-width: 320px;
  border-left: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
}

/* 放大：占满对话工作区（顶部栏保持横跨整行） */
.tool-panel.is-focus {
  position: absolute;
  inset: 0;
  z-index: 30;
  width: 100% !important;
  min-width: 0;
  border-left: none;
}

.tool-panel.is-focus .tool-resizer {
  display: none;
}

.tool-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -3px;
  z-index: 2;
  width: 6px;
  cursor: col-resize;
}

.tool-resizer:hover {
  background: var(--el-color-primary-light-7);
}

.tool-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: 44px;
  padding: 0 8px 0 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.tool-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.tool-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.tool-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.tool-tab:hover {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
}

.tool-tab.active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-weight: 600;
}

.tool-body {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

/* 移动端：工作栏铺满侧栏之外的对话工作区，侧栏占位时自动缩放到剩余宽度 */
@media (max-width: 992px) {
  .tool-panel {
    position: absolute;
    inset: 0;
    z-index: 2;
    width: 100% !important;
    max-width: none;
    min-width: 0;
    border-left: none;
  }

  .tool-resizer {
    display: none;
  }

  .tool-body {
    overscroll-behavior: contain;
  }
}
</style>
