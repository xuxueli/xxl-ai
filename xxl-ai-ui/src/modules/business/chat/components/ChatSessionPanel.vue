<!--
  ChatSessionPanel（公开对话页左侧会话面板）
  会话列表 + 新建 / 重命名 / 删除 + 访客信息 / 帮助中心 / 主题 / 全屏入口

  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import { ref } from 'vue'
import type { DropdownInstance } from 'element-plus'
import logo from '@/assets/images/logo.png'
import { t } from '@/i18n'
import { SvgIcon } from '@/components'
import type { AgentChatInfo } from '../types'
import type { Session, SessionStatus } from '@/modules/business/session/types'

defineProps<{
  agent?: AgentChatInfo
  sessions: Session[]
  currentSessionId?: number
  loading: boolean
  collapsed: boolean
  visitorId: string
  dark: boolean
  fullscreen: boolean
  scheduleActive: boolean
}>()
const emit = defineEmits<{
  refresh: []
  create: []
  select: [sessionId: number]
  rename: [session: Session]
  delete: [session: Session]
  visitorCommand: [command: string]
  toggleTheme: []
  toggleFullscreen: []
  openSchedule: []
  openHelp: []
}>()

/** 会话行「更多」下拉实例：右键与点击 ... 共用同一菜单，按会话 id 缓存锚点 */
const sessionMenus = new Map<number, DropdownInstance>()
const sessionMenuBinders = new Map<number, (el: unknown) => void>()
function sessionMenuRef(id: number): (el: unknown) => void {
  let binder = sessionMenuBinders.get(id)
  if (!binder) {
    binder = (el: unknown) => {
      if (el) {
        sessionMenus.set(id, el as DropdownInstance)
      } else {
        sessionMenus.delete(id)
      }
    }
    sessionMenuBinders.set(id, binder)
  }
  return binder
}

/** 右键会话行：打开行内「更多」菜单（与点击 ... 同一菜单） */
function openSessionMenu(id: number): void {
  sessionMenus.get(id)?.handleOpen()
}

/** 会话菜单命令：重命名 / 删除 */
function onSessionCommand(session: Session, command: string): void {
  if (command === 'rename') {
    emit('rename', session)
  } else if (command === 'delete') {
    emit('delete', session)
  }
}

/** 访客下拉命令：透传给页面处理 */
function onVisitorCommand(command: string) {
  emit('visitorCommand', command)
}

/** 与 Desk 一致：仅运行中 / 失败展示状态点，完成与终止不打扰 */
function statusVisible(status?: SessionStatus): boolean {
  return status === 'running' || status === 'failed'
}

/** 会话状态文案 */
function statusLabel(status?: SessionStatus): string {
  return status ? t(`business.chat.status.${status}` as never) : ''
}
</script>

<template>
  <aside class="session-panel" :class="{ collapsed }">
    <div class="session-header">
      <div class="agent-title" :title="t('business.chat.refresh')" @click="emit('refresh')">
        <img v-if="logo" :src="logo" class="agent-logo" alt="logo" />
        <span class="agent-name">{{ agent?.name || 'Agent' }}</span>
      </div>
      <nav class="session-nav">
        <button
          type="button"
          class="nav-menu"
          :class="{ active: !scheduleActive && !currentSessionId }"
          @click="emit('create')"
        >
          <SvgIcon class="nav-svg" icon-class="message" />
          <span>{{ t('business.chat.newChat') }}</span>
        </button>
        <button
          type="button"
          class="nav-menu"
          :class="{ active: scheduleActive }"
          @click="emit('openSchedule')"
        >
          <SvgIcon class="nav-svg" icon-class="timer" />
          <span>{{ t('business.schedule.menu') }}</span>
        </button>
      </nav>
      <div class="history-title">{{ t('business.chat.history') }}</div>
    </div>
    <div class="session-list" v-loading="loading">
      <div
        v-for="session in sessions"
        :key="session.id"
        class="session-item"
        :class="{ active: session.id === currentSessionId }"
        @click="emit('select', session.id)"
        @contextmenu.prevent="openSessionMenu(session.id)"
      >
        <span class="session-title" :title="session.title || t('business.chat.newChat')">{{ session.title || t('business.chat.newChat') }}</span>
        <!-- 与 Desk 一致：行尾元信息（状态点 + 定时任务图标）在前，更多菜单在最后 -->
        <span class="session-trailing" @click.stop>
          <span class="session-meta">
            <el-tooltip v-if="statusVisible(session.status)" :content="statusLabel(session.status)" placement="top">
              <span
                class="session-status"
                :class="`session-status--${session.status}`"
                role="img"
                :aria-label="statusLabel(session.status)"
              >
                <span class="session-status-dot" />
              </span>
            </el-tooltip>
            <el-tooltip v-if="session.triggerType === 'schedule'" :content="t('business.schedule.sessionBadge')" placement="top">
              <SvgIcon class="session-schedule-icon" icon-class="timer" />
            </el-tooltip>
          </span>
          <el-dropdown
            :ref="sessionMenuRef(session.id)"
            trigger="click"
            @command="(command: string) => onSessionCommand(session, command)"
          >
            <button type="button" class="session-more" :title="t('business.chat.moreActions')" :aria-label="t('business.chat.moreActions')">
              <el-icon><MoreFilled /></el-icon>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="rename">
                  <el-icon><EditPen /></el-icon>{{ t('business.chat.renameSession') }}
                </el-dropdown-item>
                <el-dropdown-item command="delete">
                  <el-icon><Delete /></el-icon>{{ t('business.chat.deleteSession') }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </span>
      </div>
      <el-empty v-if="!loading && sessions.length === 0" :description="t('business.chat.noSession')" :image-size="60" />
    </div>
    <!-- 底部：帮助中心独立菜单（吸底） -->
    <nav class="session-bottom-nav">
      <button type="button" class="nav-menu" @click="emit('openHelp')">
        <SvgIcon class="nav-svg" icon-class="guide" />
        <span>{{ t('business.chat.helpCenter') }}</span>
      </button>
    </nav>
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
  width: 240px;
  flex-shrink: 0;
  height: 100%;
  background: var(--ac-sidebar-bg);
  border-right: 1px solid var(--ac-border-soft);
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
  padding: 10px 12px 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.agent-title {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 4px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.2px;
  color: var(--ac-text);
  cursor: pointer;
}

.agent-logo {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  flex-shrink: 0;
}

.agent-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-menu {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 40px;
  padding: 0 10px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--ac-text-regular);
  font-size: 14px;
  font-weight: 400;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;

  .nav-svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    color: var(--ac-text-regular);
    transition: color 0.15s ease;
  }

  &:hover {
    background: var(--ac-hover-bg);
    color: var(--ac-text);

    .nav-svg {
      color: var(--ac-text);
    }
  }

  &.active {
    background: var(--ac-active-bg);
    color: var(--ac-text);

    .nav-svg {
      color: var(--ac-text);
    }
  }
}

.history-title {
  padding: 14px 10px 8px;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.4;
  color: var(--ac-text-secondary);
}

.session-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 12px 10px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 10px;
  border-radius: 10px;
  cursor: pointer;
  margin-bottom: 2px;
  color: var(--ac-text-regular);

  &:hover {
    background: var(--ac-hover-bg);
  }

  &.active {
    background: var(--ac-active-bg);
    color: var(--ac-text);
    font-weight: 500;
  }
}

/* 深色：选中会话同样使用中性高亮底 */
.agent-chat-page.theme-dark .session-item.active {
  color: var(--ac-text);
}

.session-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  line-height: 1.4;
}

/* 行尾：元信息（状态点 + 任务图标）始终可见，更多操作悬浮显示但保留占位 */
.session-trailing {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.session-meta {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.session-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--ac-text-secondary);
  cursor: pointer;
  visibility: hidden;
  transition:
    color 0.15s ease,
    background 0.15s ease;

  .el-icon {
    font-size: 14px;
  }

  &:hover,
  &:focus-visible {
    color: var(--ac-text);
    background: var(--ac-hover-bg);
  }
}

.session-item:hover .session-more,
.session-item:focus-within .session-more {
  visibility: visible;
}

.session-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 14px;
  height: 14px;
}

.session-status-dot {
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

/* 运行中：单点闪烁 */
.session-status--running {
  color: var(--el-color-warning);
}

.session-status--running .session-status-dot {
  animation: session-status-pulse 1s ease-in-out infinite;
}

/* 失败：单点常驻提示 */
.session-status--failed {
  color: var(--el-color-danger);
  opacity: 0.55;
}

@keyframes session-status-pulse {
  0%,
  100% {
    opacity: 0.2;
  }
  50% {
    opacity: 0.9;
  }
}

.session-schedule-icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  font-size: 14px;
  color: var(--ac-text-secondary);
}

@media (prefers-reduced-motion: reduce) {
  .session-status--running .session-status-dot {
    opacity: 0.55;
    animation: none;
  }
}

.session-bottom-nav {
  flex-shrink: 0;
  padding: 0 12px 8px;
}

.session-footer {
  flex-shrink: 0;
  padding: 12px 16px;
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
  width: 15px;
  height: 15px;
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
  font-size: 14px;
  line-height: 1.4;
  outline: none;

  .visitor-icon {
    font-size: 14px;
  }

  .visitor-arrow {
    font-size: 11px;
  }
}

/* 触屏设备无 hover：更多操作常显 */
@media (hover: none) {
  .session-more {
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
    width: 240px;
    padding-top: env(safe-area-inset-top, 0px);
    transform: translateX(0);
    transition: transform 0.28s ease;

    &.collapsed {
      width: 240px;
      transform: translateX(-100%);
      border-right-color: transparent;
      box-shadow: none;
      pointer-events: none;
    }
  }

  .session-list {
    overscroll-behavior: contain;
  }
}
</style>
