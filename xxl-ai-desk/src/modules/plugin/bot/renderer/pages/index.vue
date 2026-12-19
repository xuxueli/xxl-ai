<script setup lang="ts">
/*
 * Bot 扩展中心入口页：顶部 TAB 切换 Bot 会话 / 工作看板 / 运行配置。
 * @author xuxueli 2026-12-19
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PluginCenterShell } from '@modules/plugin/plugin/renderer'
import BotChatPage from './chat/index.vue'
import BotTasksPage from './tasks/index.vue'
import BotConfigPage from './config/index.vue'

type BotTabKey = 'chat' | 'tasks' | 'config'

/* 入口 TAB：复用 Bot 模块现有词条 */
const TABS = [
  { key: 'chat', labelKey: 'bot.nav.chat' },
  { key: 'tasks', labelKey: 'bot.nav.tasks' },
  { key: 'config', labelKey: 'bot.nav.config' }
]

const route = useRoute()
const router = useRouter()

/* query.tab 归一：非法或缺失均回退 Bot 会话 */
const activeTab = computed<BotTabKey>(() => {
  const tab = route.query.tab
  return tab === 'tasks' || tab === 'config' ? tab : 'chat'
})

/* 切换 TAB：仅更新 query，保持扩展中心 Bot 菜单高亮 */
function onTabChange(key: string): void {
  const tab: BotTabKey = key === 'tasks' || key === 'config' ? key : 'chat'
  if (tab === activeTab.value) {
    return
  }
  const query = tab === 'chat' ? {} : { tab }
  void router.replace({ path: '/plugin/bot', query })
}
</script>

<template>
  <PluginCenterShell
    :tabs="TABS"
    :active="activeTab"
    @update:active="onTabChange"
  >
    <div class="bot-center">
      <BotChatPage v-if="activeTab === 'chat'" />
      <BotTasksPage v-else-if="activeTab === 'tasks'" />
      <BotConfigPage v-else />
    </div>
  </PluginCenterShell>
</template>

<style scoped lang="scss">
/* 扩展中心正文容器：撑满剩余高度，供子页内部滚动 */
.bot-center {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
