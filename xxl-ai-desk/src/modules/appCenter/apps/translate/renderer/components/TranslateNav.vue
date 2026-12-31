<script setup lang="ts">
/*
 * 翻译应用左侧导航：文本翻译 / 翻译设置两个菜单。
 * @author xuxueli 2026-12-19
 */
import { ChatLineSquare, Setting } from '@element-plus/icons-vue'
import { t } from '@modules/common/renderer/i18n'
import type { TranslateMenuKey } from '../store'

defineProps<{
  /* 当前菜单 */
  active: TranslateMenuKey
}>()

const emit = defineEmits<{
  select: [key: TranslateMenuKey]
}>()

/* 固定两个菜单项 */
const MENUS: Array<{ key: TranslateMenuKey; labelKey: string; icon: typeof ChatLineSquare }> = [
  { key: 'text', labelKey: 'translate.nav.text', icon: ChatLineSquare },
  { key: 'settings', labelKey: 'translate.nav.settings', icon: Setting }
]
</script>

<template>
  <aside class="translate-nav">
    <header class="translate-nav-head">
      <h1 class="translate-nav-title">{{ t('translate.title') }}</h1>
    </header>

    <nav class="translate-nav-body">
      <button
        v-for="menu in MENUS"
        :key="menu.key"
        class="translate-nav-item"
        :class="{ active: menu.key === active }"
        type="button"
        @click="emit('select', menu.key)"
      >
        <span class="translate-nav-icon">
          <el-icon><component :is="menu.icon" /></el-icon>
        </span>
        <span class="translate-nav-label">{{ t(menu.labelKey) }}</span>
      </button>
    </nav>
  </aside>
</template>

<style scoped lang="scss">
.translate-nav {
  flex-shrink: 0;
  width: var(--desk-sidebar-width);
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--desk-border);
  background: var(--desk-surface-sidebar);
}

.translate-nav-head {
  padding: 10px 16px 12px;
}

.translate-nav-title {
  margin: 0;
  color: var(--desk-text);
  font-size: var(--desk-font-lg);
  font-weight: 600;
  line-height: 32px;
}

.translate-nav-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.translate-nav-item {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-family: inherit;
  font-size: var(--desk-font-base);
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  text-align: left;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.translate-nav-item:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.translate-nav-item.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
  font-weight: 600;
}

.translate-nav-icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--desk-icon-md);
}

.translate-nav-label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
