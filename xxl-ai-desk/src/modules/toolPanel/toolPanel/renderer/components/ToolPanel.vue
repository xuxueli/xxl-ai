<script setup lang="ts">
/*
 * 右侧「工具面板」：顶部横向 Tab（文件 / 浏览器 / Git / 终端，开发者模式下追加会话观测）切换工具，
 * 选定后承载对应面板；显隐、宽度、当前 Tab 与布局模式均按会话隔离。
 */
import { computed, ref, watch } from 'vue'
import { useToolPanelStore, type ToolPanelTab } from '@modules/toolPanel/toolPanel/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { t } from '@modules/common/renderer/i18n'
import { DeskTooltip } from '@modules/common/renderer/components'
import { FilePanel } from '@modules/toolPanel/file/renderer'
import {
  GitIcon,
  GlobeIcon,
  PanelMaximizeIcon,
  PanelRestoreIcon,
  TerminalIcon
} from '@modules/common/renderer/components/icons'
import { BrowserPanel } from '@modules/toolPanel/browser/renderer'
import { GitPanel } from '@modules/toolPanel/git/renderer'
import { TerminalPanel } from '@modules/toolPanel/terminal/renderer'
import { ObservationPanel } from '@modules/toolPanel/observation/renderer'

const props = defineProps<{
  sessionId: string
  /* 是否为当前激活会话面板：后台面板不触发轮询 / 监听 */
  active?: boolean
  root?: string
  projectName?: string
  projectId?: number
}>()

/* 工具面板 store：提供本会话的显隐 / 宽度 / 当前 Tab / 布局模式 */
const toolPanelStore = useToolPanelStore()
/* 应用设置：开发者模式决定是否展示「会话观测」 */
const settings = useSettingsStore()
const developerMode = computed(() => settings.settings.developerMode)

/* 当前会话的工具面板状态 */
const panel = computed(() => toolPanelStore.sliceOf(props.sessionId).panel)
/* 当前 Tab（模板与监听统一取值） */
const activeTab = computed<ToolPanelTab>(() => panel.value.activeTab)

/* 面板首次打开后保持挂载（切换 Tab 用 v-show），保留文件树 / 浏览器页面状态 */
const opened = ref<Record<ToolPanelTab, boolean>>({
  files: false,
  browser: false,
  terminal: false,
  git: false,
  observation: false
})

/* 标记已打开过的 Tab，使其面板首次打开后保持挂载（切换用 v-show）；
 * 工具面板未展开时不挂载具体工具，避免最近会话面板各自加载文件树等资源 */
watch(
  [activeTab, () => panel.value.visible],
  ([tab, visible]) => {
    if (visible) {
      opened.value[tab] = true
    }
  },
  { immediate: true }
)

/* 关闭开发者模式后若仍停留在会话观测 Tab，回退到文件面板，避免空白 */
watch(
  [developerMode, activeTab],
  ([enabled, tab]) => {
    if (!enabled && tab === 'observation') {
      toolPanelStore.setTab(props.sessionId, 'files')
    }
  },
  { immediate: true }
)

/* 打开指定 Tab（顶部 Tab 点击） */
function openTab(tab: ToolPanelTab): void {
  toolPanelStore.openTab(props.sessionId, tab)
}

/* 切换布局模式（focus 后占满正文区） */
function toggleFocus(): void {
  toolPanelStore.togglePanelFocus(props.sessionId)
}
</script>

<template>
  <div class="tool-panel">
    <div class="tool-panel-header">
      <!-- 工具 Tab：横向摆放，点击直接切换到对应工具内容 -->
      <div class="tool-tabs">
        <button
          class="tool-tab"
          :class="{ active: activeTab === 'files' }"
          @click="openTab('files')"
        >
          <el-icon><Folder /></el-icon>
          <span>{{ t('panel.files') }}</span>
        </button>
        <button
          class="tool-tab"
          :class="{ active: activeTab === 'browser' }"
          @click="openTab('browser')"
        >
          <GlobeIcon class="tool-tab-icon" />
          <span>{{ t('panel.browser') }}</span>
        </button>
        <button
          class="tool-tab"
          :class="{ active: activeTab === 'git' }"
          @click="openTab('git')"
        >
          <GitIcon class="tool-tab-icon" />
          <span>{{ t('git.tab') }}</span>
        </button>
        <button
          class="tool-tab"
          :class="{ active: activeTab === 'terminal' }"
          @click="openTab('terminal')"
        >
          <TerminalIcon class="tool-tab-icon" />
          <span>{{ t('toolPanel.terminal') }}</span>
        </button>
        <button
          v-if="developerMode"
          class="tool-tab"
          :class="{ active: activeTab === 'observation' }"
          @click="openTab('observation')"
        >
          <el-icon><Document /></el-icon>
          <span>{{ t('toolPanel.observation.tab') }}</span>
        </button>
      </div>
      <div class="tool-actions">
        <DeskTooltip :content="panel.mode === 'focus' ? t('panel.restore') : t('panel.maximize')">
          <button
            class="icon-button"
            :class="{ active: panel.mode === 'focus' }"
            :aria-label="panel.mode === 'focus' ? t('panel.restore') : t('panel.maximize')"
            @click="toggleFocus"
          >
            <PanelRestoreIcon v-if="panel.mode === 'focus'" class="tool-action-icon" />
            <PanelMaximizeIcon v-else class="tool-action-icon" />
          </button>
        </DeskTooltip>
      </div>
    </div>

    <div class="tool-panel-body">
      <FilePanel
        v-if="opened.files"
        v-show="activeTab === 'files'"
        :session-id="props.sessionId"
        :active="props.active === true && panel.visible && activeTab === 'files'"
        :project-id="props.projectId"
        :root="props.root"
        :project-name="props.projectName"
      />
      <BrowserPanel
        v-if="opened.browser"
        v-show="activeTab === 'browser'"
        :session-id="props.sessionId"
        :active="props.active === true && panel.visible && activeTab === 'browser'"
      />
      <ObservationPanel
        v-if="opened.observation"
        v-show="activeTab === 'observation'"
        :session-id="props.sessionId"
        :active="props.active === true && panel.visible && activeTab === 'observation'"
      />
      <TerminalPanel
        v-if="opened.terminal"
        v-show="activeTab === 'terminal'"
        :session-id="props.sessionId"
        :cwd="props.root"
        :title="props.projectName || t('toolPanel.terminal')"
        :visible="props.active === true && panel.visible && activeTab === 'terminal'"
      />
      <GitPanel
        v-if="opened.git"
        v-show="activeTab === 'git'"
        :session-id="props.sessionId"
        :project-id="props.projectId"
        :active="props.active === true && panel.visible && activeTab === 'git'"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.tool-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.tool-panel-header {
  height: var(--desk-toolbar-height);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 8px 0 16px;
  border-bottom: 1px solid var(--desk-border);
}

/* 工具 Tab：横向并排，选中项浅底高亮 */
.tool-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  -webkit-app-region: no-drag;
}

.tool-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 9px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.tool-tab:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.tool-tab.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
  font-weight: 600;
}

.tool-tab-icon {
  width: 14px;
  height: 14px;
}

.tool-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

/* 头部操作按钮跟随工具条高度收敛，避免 30px 的通用图标按钮撑满 32px 行 */
.tool-actions .icon-button {
  width: 24px;
  height: 24px;
  border-radius: var(--desk-radius-sm);
}

/* 聚焦模式下保持按钮高亮，提示当前面板已放大 */
.tool-actions .icon-button.active {
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

/* 自绘面板图标：与 icon-button 字号同尺寸 */
.tool-action-icon {
  width: var(--desk-icon-md);
  height: var(--desk-icon-md);
}

.tool-panel-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.tool-panel-body > * {
  flex: 1;
  min-height: 0;
}
</style>
