<!--
  ChatHeader（对话页顶部栏）
  左侧面板开关 + Agent 介绍 + 右侧工具面板开关

  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import { t } from '@/i18n'

defineProps<{
  collapsed: boolean
  intro: string
  toolPanelVisible: boolean
}>()
const emit = defineEmits<{
  togglePanel: []
  toggleToolPanel: []
}>()
</script>

<template>
  <div class="chat-header">
    <el-icon
      class="panel-toggle"
      :title="collapsed ? t('business.chat.expandMenu') : t('business.chat.collapseMenu')"
      @click="emit('togglePanel')"
    >
      <Expand v-if="collapsed" />
      <Fold v-else />
    </el-icon>
    <span class="chat-intro">{{ intro }}</span>
    <button
      class="tool-toggle"
      :class="{ active: toolPanelVisible }"
      :title="t('business.chat.toolPanel.title')"
      @click="emit('toggleToolPanel')"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="3.5" width="15" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M7 7.2 9.6 10 7 12.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M12.8 4.2v11.6" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.chat-header {
  height: 50px;
  flex-shrink: 0;
  background: var(--ac-surface);
  border-bottom: 1px solid var(--ac-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 20px;
  color: var(--ac-text-secondary);
  font-size: 13px;
  overflow: hidden;
}

/* 左侧面板折叠 / 展开按钮 */
.panel-toggle {
  flex-shrink: 0;
  font-size: 18px;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition: color 0.2s;

  &:hover {
    color: var(--el-color-primary);
  }
}

.chat-intro {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 16px;
}

/* 右上角工具面板开关 */
.tool-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.tool-toggle svg {
  width: 16px;
  height: 16px;
}

.tool-toggle:hover {
  background: var(--ac-hover-bg);
  color: var(--ac-text);
}

.tool-toggle.active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

@media (max-width: 992px) {
  .chat-header {
    height: calc(50px + env(safe-area-inset-top, 0px));
    padding: env(safe-area-inset-top, 0px) calc(12px + env(safe-area-inset-right, 0px)) 0
      calc(12px + env(safe-area-inset-left, 0px));
  }
}
</style>
