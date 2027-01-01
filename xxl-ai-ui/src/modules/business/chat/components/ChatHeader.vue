<!--
  ChatHeader（对话页顶部栏）
  展开态：Agent 介绍 + 工具面板开关
  收起态：保留品牌、展开入口与新对话快捷入口
  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import logo from '@/assets/images/logo.png'
import { SvgIcon } from '@/components'
import { t } from '@/i18n'

defineProps<{
  collapsed: boolean
  agentName: string
  intro: string
  toolPanelVisible: boolean
}>()
const emit = defineEmits<{
  togglePanel: []
  toggleToolPanel: []
  create: []
}>()
</script>

<template>
  <div class="chat-header">
    <template v-if="collapsed">
      <div class="collapsed-brand">
        <img v-if="logo" :src="logo" class="collapsed-logo" alt="logo" />
        <span class="collapsed-name">{{ agentName }}</span>
      </div>
      <span class="header-divider"></span>
    </template>
    <el-icon
      class="panel-toggle"
      :title="collapsed ? t('business.chat.expandMenu') : t('business.chat.collapseMenu')"
      @click="emit('togglePanel')"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="3.5" width="15" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M6.2 4.2v11.6" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path
          :d="collapsed ? 'M9.6 7.2 12.2 10 9.6 12.8' : 'M12.2 7.2 9.6 10 12.2 12.8'"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </el-icon>
    <SvgIcon
      v-if="collapsed"
      class="quick-new"
      icon-class="message"
      :title="t('business.chat.newChat')"
      @click="emit('create')"
    />
    <span class="chat-intro" :class="{ 'is-collapsed': collapsed }">{{ intro }}</span>
    <button
      class="tool-toggle"
      :class="{ active: toolPanelVisible }"
      :title="t('business.chat.toolPanel.title')"
      @click="emit('toggleToolPanel')"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="3.5" width="15" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path
          :d="toolPanelVisible ? 'M10 7.2 7.4 10 10 12.8' : 'M7.4 7.2 10 10 7.4 12.8'"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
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
  border-bottom: 1px solid var(--ac-border-soft);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 24px;
  color: var(--ac-text-secondary);
  font-size: 14px;
  line-height: 1.4;
  overflow: hidden;
}

.collapsed-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  color: var(--ac-text);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.collapsed-logo {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  flex-shrink: 0;
}

.collapsed-name {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-divider {
  width: 1px;
  height: 18px;
  flex-shrink: 0;
  background: var(--ac-border);
}

/* 面板展开 / 收起按钮 */
.panel-toggle {
  flex-shrink: 0;
  width: 17px;
  height: 17px;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition: color 0.15s;

  svg {
    display: block;
    width: 17px;
    height: 17px;
  }

  &:hover {
    color: var(--ac-text);
  }
}

/* 收起态顶部新对话快捷图标 */
.quick-new {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition: color 0.15s;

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
  font-size: 14px;
  color: var(--ac-text-secondary);
}

.chat-intro.is-collapsed {
  margin-left: 4px;
  font-size: 13px;
  color: var(--ac-text-secondary);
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
  width: 17px;
  height: 17px;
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
