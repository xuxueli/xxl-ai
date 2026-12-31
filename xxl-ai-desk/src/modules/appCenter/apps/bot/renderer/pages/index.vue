<script setup lang="ts">
/*
 * Bot 应用页：左侧菜单切换 Bot 会话 / 工作看板 / 运行配置。
 * @author xuxueli 2026-12-19
 */
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { t } from '@modules/common/renderer/i18n'
import { useAppCenterStore } from '@modules/appCenter/appCenter/renderer'
import BotChatPage from './chat/index.vue'
import BotTasksPage from './tasks/index.vue'
import BotConfigPage from './config/index.vue'

type BotTabKey = 'chat' | 'tasks' | 'config'

/* 左侧菜单项：复用 Bot 模块现有词条 */
const TABS = [
  { key: 'chat', labelKey: 'bot.nav.chat', icon: 'User' },
  { key: 'tasks', labelKey: 'bot.nav.tasks', icon: 'Finished' },
  { key: 'config', labelKey: 'bot.nav.config', icon: 'Setting' }
]

const route = useRoute()
const router = useRouter()
const appCenter = useAppCenterStore()

/* query.tab 归一：非法或缺失均回退 Bot 会话 */
const activeTab = computed<BotTabKey>(() => {
  const tab = route.query.tab
  return tab === 'tasks' || tab === 'config' ? tab : 'chat'
})

/* 切换菜单：仅更新 query */
function onTabChange(key: string): void {
  const tab: BotTabKey = key === 'tasks' || key === 'config' ? key : 'chat'
  if (tab === activeTab.value) {
    return
  }
  const query = tab === 'chat' ? {} : { tab }
  void router.replace({ path: '/apps/bot', query })
}

/* 停用后离开 Bot 应用页 */
watch(
  () => appCenter.stateOf('bot').enabled,
  (enabled) => {
    if (!enabled) {
      void router.replace('/apps/installed')
    }
  }
)

onMounted(async () => {
  await appCenter.ensureLoaded()
  const state = appCenter.stateOf('bot')
  /* 未安装：先去应用市场安装 */
  if (!state.installed) {
    void router.replace('/apps/market')
    return
  }
  if (!state.enabled) {
    void router.replace('/apps/installed')
  }
})
</script>

<template>
  <div class="bot-center">
    <aside class="bot-nav">
      <div class="bot-nav-head">
        <div class="bot-nav-title">{{ t('bot.title') }}</div>
      </div>
      <el-scrollbar class="bot-nav-list">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          class="bot-nav-item"
          :class="{ active: tab.key === activeTab }"
          type="button"
          @click="onTabChange(tab.key)"
        >
          <el-icon class="bot-nav-icon"><component :is="tab.icon" /></el-icon>
          <span>{{ t(tab.labelKey) }}</span>
        </button>
      </el-scrollbar>
    </aside>
    <div class="bot-center-body">
      <BotChatPage v-if="activeTab === 'chat'" />
      <BotTasksPage v-else-if="activeTab === 'tasks'" />
      <BotConfigPage v-else />
    </div>
  </div>
</template>

<style scoped lang="scss">
.bot-center {
  height: 100%;
  display: flex;
  overflow: hidden;
  background: var(--desk-bg);
}

/* 左侧菜单：与全局侧栏 / 工具箱左栏保持同宽、同头、同行样式 */
.bot-nav {
  flex-shrink: 0;
  width: var(--desk-sidebar-width);
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--desk-border);
  background: var(--desk-surface-sidebar);
}

.bot-nav-head {
  flex-shrink: 0;
  padding: 10px 16px 12px;
}

.bot-nav-title {
  color: var(--desk-text);
  font-size: var(--desk-font-lg);
  font-weight: 600;
  line-height: 32px;
}

.bot-nav-list {
  flex: 1;
  min-height: 0;
  padding: 0 10px;
}

.bot-nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 36px;
  margin-bottom: 2px;
  padding: 0 6px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-base);
  font-weight: 400;
  text-align: left;
  cursor: pointer;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.bot-nav-item:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.bot-nav-item.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
}

.bot-nav-icon {
  flex-shrink: 0;
  font-size: var(--desk-icon-sm);
}

.bot-center-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
