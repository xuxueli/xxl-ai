<script setup lang="ts">
/*
 * 应用中心 - 我的应用：已安装应用列表，卡片与应用市场一致，仅展示范围不同。
 * @author xuxueli 2026-11-08
 */
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@modules/common/renderer/i18n'
import { PageHeading } from '@modules/common/renderer/components'
import AppCard from '@modules/appCenter/appCenter/renderer/components/AppCard.vue'
import { useAppActions } from '@modules/appCenter/appCenter/renderer'

const router = useRouter()
const {
  store,
  busyId,
  settingsVisible,
  settingsComponent,
  uninstall,
  toggle,
  open,
  openSettings
} = useAppActions()

onMounted(async () => {
  await store.ensureLoaded()
})
</script>

<template>
  <div class="app-page">
    <PageHeading
      :title="t('appCenter.myApps')"
      :description="t('appCenter.myAppsHint')"
    />

    <el-scrollbar class="app-page-body">
      <div v-if="store.installedApps.length > 0" class="app-grid">
        <AppCard
          v-for="app in store.installedApps"
          :key="app.id"
          :app="app"
          :busy="busyId === app.id"
          @uninstall="uninstall(app)"
          @toggle="(value) => toggle(app, value)"
          @settings="openSettings(app)"
          @open="open(app)"
        />
      </div>

      <div v-else class="app-empty">
        <el-icon class="app-empty-icon"><Grid /></el-icon>
        <div class="app-empty-title">{{ t('appCenter.emptyInstalled') }}</div>
        <div class="app-empty-tip">{{ t('appCenter.emptyInstalledTip') }}</div>
        <el-button type="primary" @click="router.push('/apps/market')">
          {{ t('appCenter.goMarket') }}
        </el-button>
      </div>
    </el-scrollbar>

    <component
      :is="settingsComponent"
      v-if="settingsComponent"
      v-model="settingsVisible"
    />
  </div>
</template>

<style scoped lang="scss">
.app-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--desk-bg);
}

.app-page-body {
  flex: 1;
  min-height: 0;
  padding: 16px 28px 32px;
}

.app-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 320px));
  justify-content: start;
  gap: 16px;
  max-width: 1400px;
}

.app-empty {
  max-width: 420px;
  margin: 80px auto 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--desk-text-tertiary);
  text-align: center;
}

.app-empty-icon {
  font-size: var(--desk-icon-xl);
}

.app-empty-title {
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-md);
}

.app-empty-tip {
  margin-bottom: 8px;
  font-size: var(--desk-font-sm);
  line-height: 1.6;
}
</style>
