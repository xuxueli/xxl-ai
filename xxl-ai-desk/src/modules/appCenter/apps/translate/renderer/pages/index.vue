<script setup lang="ts">
/*
 * 翻译应用页：左侧两个菜单 + 右侧文本翻译 / 翻译设置工作区。
 * @author xuxueli 2026-12-19
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@modules/common/renderer/api'
import { useAppCenterStore } from '@modules/appCenter/appCenter/renderer'
import TranslateNav from '../components/TranslateNav.vue'
import TextTranslatePage from '../components/TextTranslatePage.vue'
import TranslateSettingsPage from '../components/TranslateSettingsPage.vue'
import { useTranslateStore, type TranslateMenuKey } from '../store'

const router = useRouter()
const appCenter = useAppCenterStore()
const store = useTranslateStore()
const active = ref<TranslateMenuKey>('text')
let unsubscribe: (() => void) | null = null

/* 停用后离开翻译页 */
watch(
  () => appCenter.stateOf('translate').enabled,
  (enabled) => {
    if (!enabled) {
      void router.replace('/apps/installed')
    }
  }
)

onMounted(async () => {
  await appCenter.ensureLoaded()
  const state = appCenter.stateOf('translate')
  if (!state.installed) {
    void router.replace('/apps/market')
    return
  }
  if (!state.enabled) {
    void router.replace('/apps/installed')
    return
  }
  unsubscribe = api.translate.onEvent(store.handleEvent)
  try {
    await store.ensureLoaded()
  } catch (error) {
    store.error = (error as Error).message
  }
})

onBeforeUnmount(() => {
  unsubscribe?.()
  unsubscribe = null
  if (store.translating) {
    void store.abort()
  }
})
</script>

<template>
  <div class="translate-app">
    <TranslateNav :active="active" @select="active = $event" />
    <main class="translate-main">
      <TextTranslatePage v-show="active === 'text'" />
      <TranslateSettingsPage v-show="active === 'settings'" />
    </main>
  </div>
</template>

<style scoped lang="scss">
.translate-app {
  height: 100%;
  display: flex;
  overflow: hidden;
  background: var(--desk-bg);
}

.translate-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
</style>
