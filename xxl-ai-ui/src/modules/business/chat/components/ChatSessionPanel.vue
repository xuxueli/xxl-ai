<!--
  ChatSessionPanel（公开对话页左侧会话面板）
  会话列表 + 新建 / 重命名 / 删除 + 访客信息 / 主题 / 全屏入口

  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import logo from '@/assets/images/logo.png'
import { t } from '@/i18n'
import { SvgIcon } from '@/components'
import type { AgentChatInfo } from '../types'
import type { Session } from '@/modules/business/session/types'

defineProps<{
  agent?: AgentChatInfo
  sessions: Session[]
  currentSessionId?: number
  loading: boolean
  collapsed: boolean
  editingSessionId?: number
  isRunning: (session: Session) => boolean
  visitorId: string
  dark: boolean
  fullscreen: boolean
}>()
const editingTitle = defineModel<string>('editingTitle', { required: true })
const emit = defineEmits<{
  refresh: []
  create: []
  select: [sessionId: number]
  delete: [session: Session]
  startEdit: [session: Session]
  saveTitle: [session: Session]
  cancelEdit: []
  visitorCommand: [command: string]
  toggleTheme: []
  toggleFullscreen: []
}>()

/** 访客下拉命令：透传给页面处理 */
function onVisitorCommand(command: string) {
  emit('visitorCommand', command)
}
</script>

<template>
  <aside class="session-panel" :class="{ collapsed }">
    <div class="session-header">
      <div class="agent-title" :title="t('business.chat.refresh')" @click="emit('refresh')">
        <img v-if="logo" :src="logo" class="agent-logo" alt="logo" />
        <span class="agent-name">{{ agent?.name || 'Agent' }}</span>
      </div>
      <div class="session-actions">
        <el-button class="new-chat-btn" type="primary" plain round icon="Plus" @click="emit('create')">
          {{ t('business.chat.newChat') }}
        </el-button>
      </div>
    </div>
    <div class="session-list" v-loading="loading">
      <div
        v-for="session in sessions"
        :key="session.id"
        class="session-item"
        :class="{ active: session.id === currentSessionId }"
        @click="emit('select', session.id)"
      >
        <el-input
          v-if="editingSessionId === session.id"
          v-model="editingTitle"
          class="session-title-input"
          size="small"
          maxlength="50"
          @click.stop
          @keyup.enter="emit('saveTitle', session)"
          @keyup.esc="emit('cancelEdit')"
          @blur="emit('saveTitle', session)"
        />
        <template v-else>
          <span class="session-title" :title="session.title">{{ session.title }}</span>
          <el-icon class="session-edit" @click.stop="emit('startEdit', session)"><EditPen /></el-icon>
        </template>
        <el-icon class="session-del" @click.stop="emit('delete', session)"><Delete /></el-icon>
        <span v-if="isRunning(session)" class="session-running" :title="t('business.chat.sessionRunning')"></span>
      </div>
      <el-empty v-if="!loading && sessions.length === 0" :description="t('business.chat.noSession')" :image-size="60" />
    </div>
    <!-- 底部：访客信息 + 主题切换 + 全屏切换 -->
    <div class="session-footer">
      <el-dropdown trigger="click" @command="onVisitorCommand">
        <span class="visitor-trigger" :title="visitorId">
          <el-icon class="visitor-icon"><User /></el-icon>
          <span class="visitor-label">{{ t('business.chat.visitor') }}</span>
          <el-icon class="visitor-arrow"><ArrowDown /></el-icon>
        </span>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="visitorInfo" :disabled="!visitorId">
              {{ t('business.chat.visitorInfo') }}
            </el-dropdown-item>
            <el-dropdown-item command="about">
              {{ t('business.chat.about') }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <div class="session-footer-actions">
        <!-- 主题切换：公开页独立，不受管理端影响 -->
        <SvgIcon
          class="footer-theme"
          :icon-class="dark ? 'sunny' : 'moon'"
          :title="t('business.chat.themeToggle')"
          @click="emit('toggleTheme')"
        />
        <SvgIcon
          class="footer-fullscreen"
          :icon-class="fullscreen ? 'exit-fullscreen' : 'fullscreen'"
          :title="fullscreen ? t('business.chat.exitFullscreen') : t('business.chat.fullscreen')"
          @click="emit('toggleFullscreen')"
        />
      </div>
    </div>
  </aside>
</template>

<style scoped>
.session-panel {
  width: 220px;
  flex-shrink: 0;
  height: 100%;
  background: var(--ac-surface);
  border-right: 1px solid var(--ac-border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition:
    width 0.25s ease,
    border-right-color 0.25s ease;

  &.collapsed {
    width: 0;
    border-right-color: transparent;
  }
}

.session-header {
  padding: 14px 16px;
  border-bottom: 1px solid var(--ac-border-soft);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.agent-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}

.agent-logo {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  flex-shrink: 0;
}

.agent-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-actions {
  display: flex;
  justify-content: center;
}

.session-actions .new-chat-btn {
  width: 100%;
  font-weight: 500;
  /* 淡色主题：常态 / 悬浮 / 按下均取浅色调，不描边 */
  --el-button-bg-color: var(--el-color-primary-light-9);
  --el-button-border-color: transparent;
  --el-button-text-color: var(--el-color-primary-light-3);
  --el-button-hover-bg-color: var(--el-color-primary-light-8);
  --el-button-hover-border-color: transparent;
  --el-button-hover-text-color: var(--el-color-primary-light-3);
  --el-button-active-bg-color: var(--el-color-primary-light-8);
  --el-button-active-border-color: transparent;
  --el-button-active-text-color: var(--el-color-primary-light-3);
}

/* 深色：改为实底主色按钮 + 白字，避免浅色调在深色底上发灰 */
.agent-chat-page.theme-dark .session-actions .new-chat-btn {
  --el-button-bg-color: var(--el-color-primary);
  --el-button-border-color: var(--el-color-primary);
  --el-button-text-color: #fff;
  --el-button-hover-bg-color: var(--el-color-primary-dark-2);
  --el-button-hover-border-color: var(--el-color-primary-dark-2);
  --el-button-hover-text-color: #fff;
  --el-button-active-bg-color: var(--el-color-primary-dark-3);
  --el-button-active-border-color: var(--el-color-primary-dark-3);
  --el-button-active-text-color: #fff;
}

/* 深色：会话标题编辑输入框显式取页面令牌 */
.agent-chat-page.theme-dark .session-title-input :deep(.el-input__wrapper) {
  background-color: var(--ac-input-bg);
  box-shadow: 0 0 0 1px var(--ac-input-border) inset;
}

.agent-chat-page.theme-dark .session-title-input :deep(.el-input__inner) {
  color: var(--ac-text);
}

.session-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  cursor: pointer;
  margin-bottom: 4px;
  color: var(--ac-text-regular);

  &:hover {
    background: var(--ac-hover-bg);
  }

  &.active {
    background: var(--ac-active-bg);
    color: var(--el-color-primary);
  }
}

/* 深色：选中会话用中性高亮底 + 左侧主色描边 */
.agent-chat-page.theme-dark .session-item.active {
  color: var(--ac-text);
  box-shadow: inset 2px 0 0 var(--el-color-primary);
}

.session-edit {
  visibility: hidden;
  cursor: pointer;
  flex-shrink: 0;
}

.session-item:hover .session-edit {
  visibility: visible;
}

.session-title-input {
  flex: 1;
}

.session-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}

/* 会话运行中：标题前呼吸圆点 */
.session-running {
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--el-color-warning);
  animation: session-running-pulse 1s ease-in-out infinite;
}

@keyframes session-running-pulse {
  0%,
  100% {
    opacity: 0.2;
  }
  50% {
    opacity: 0.9;
  }
}

@media (prefers-reduced-motion: reduce) {
  .session-running {
    opacity: 0.55;
    animation: none;
  }
}

.session-del {
  visibility: hidden;
  cursor: pointer;
}

.session-item:hover .session-del {
  visibility: visible;
}

.session-footer {
  flex-shrink: 0;
  padding: 14px 16px;
  border-top: 1px solid var(--ac-border-soft);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.session-footer-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.footer-theme,
.footer-fullscreen {
  width: 14px;
  height: 14px;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition: color 0.2s;

  &:hover {
    color: var(--el-color-primary);
  }
}

.visitor-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: var(--ac-text-regular);
  font-size: 13px;
  outline: none;

  .visitor-icon {
    font-size: 14px;
  }

  .visitor-arrow {
    font-size: 11px;
  }
}

/* 触屏设备无 hover：会话编辑 / 删除按钮常显 */
@media (hover: none) {
  .session-edit,
  .session-del {
    visibility: visible;
  }
}

@media (max-width: 992px) {
  .session-panel {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 20;
    width: 220px;
    padding-top: env(safe-area-inset-top, 0px);
    transform: translateX(0);
    transition: transform 0.28s ease;

    &.collapsed {
      width: 220px;
      transform: translateX(-100%);
      border-right-color: transparent;
      box-shadow: none;
      pointer-events: none;
    }
  }

  .session-list {
    overscroll-behavior: contain;
  }

  /* iOS 聚焦字号小于 16px 的输入框会自动放大页面 */
  .session-title-input :deep(.el-input__inner) {
    font-size: 16px;
  }
}
</style>
