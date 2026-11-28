<script setup lang="ts">
/*
 * 设置 - 开发者模式：控制右侧工具面板是否展示「会话观测」（观测数据始终记录）。
 * @author xuxueli 2026-11-01
 */
import { computed } from 'vue'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { t } from '@modules/common/renderer/i18n'

const settings = useSettingsStore()

/* 开关：保存后立即生效（仅影响会话观测入口展示） */
const developerMode = computed({
  get: () => settings.settings.developerMode,
  set: (value: boolean) => {
    void settings.saveSettings({ developerMode: value })
  }
})
</script>

<template>
  <div class="developer">
    <div class="settings-block-title">{{ t('settings.developerTitle') }}</div>
    <div class="settings-block-tip developer-tip">{{ t('settings.developerTip') }}</div>
    <div class="developer-field">
      <span class="developer-field-label">{{ t('settings.developerMode') }}</span>
      <el-switch v-model="developerMode" />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@modules/common/renderer/styles/settingsBlock.scss';

.developer {
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--desk-border);
}

/* 说明与下方开关的间距 */
.developer-tip {
  margin-bottom: 16px;
}

.developer-field {
  display: flex;
  align-items: center;
  gap: 12px;
}

.developer-field-label {
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
}
</style>
