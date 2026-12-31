<script setup lang="ts">
/*
 * 应用卡片：我的应用与应用市场共用，两页仅展示范围不同。
 *   - 状态统一为「圆点 + 文案」，避免颜色单独承载语义；
 *   - 右上角为启用开关，底部为操作脚：左侧设置 / 安装 / 卸载，右下角打开；
 *   - 描述最多两行，底部操作区固定，保证卡片高度一致；
 *   - 一卡最多一个主按钮，卸载使用次级危险样式。
 * @author xuxueli 2026-11-08
 */
import { computed } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import type { AppItem } from '@modules/appCenter/appCenter/renderer/store'
import { appSettingsOf } from '../appSettings'

const props = withDefaults(
  defineProps<{
    app: AppItem
    busy?: boolean
  }>(),
  { busy: false }
)
const emit = defineEmits<{
  install: []
  uninstall: []
  toggle: [value: boolean | string | number]
  open: []
  settings: []
}>()

/* 建设中状态 */
const building = computed(() => props.app.availability === 'building')

/* 已安装且非建设中：展示启用开关与打开按钮 */
const installed = computed(() => !building.value && props.app.installed)

/* 是否提供设置面板：未注册设置的应用不展示设置按钮 */
const hasSettings = computed(() => Boolean(appSettingsOf(props.app.id)))

/* 状态文案：未安装统一显示「可使用」，已安装按启用状态展示 */
const statusText = computed(() => {
  if (building.value) {
    return t('appCenter.availability.building')
  }
  if (!installed.value) {
    return t('appCenter.availability.available')
  }
  return props.app.enabled ? t('appCenter.enabled') : t('appCenter.disabled')
})

/* 状态高亮：已安装且已启用为绿色，建设中为橙色 */
const statusActive = computed(() => installed.value && props.app.enabled)
</script>

<template>
  <div class="app-card" :class="{ 'is-building': building }">
    <div class="app-card-top">
      <div class="app-icon">
        <el-icon :style="app.iconScale ? { transform: `scale(${app.iconScale})` } : undefined">
          <component :is="app.icon" />
        </el-icon>
      </div>
      <div class="app-meta">
        <div class="app-name-row">
          <span class="app-name">{{ t(app.titleKey) }}</span>
          <span class="app-category">{{ t(`appCenter.category.${app.category}`) }}</span>
        </div>
        <div class="app-status" :class="{ active: statusActive, building }">
          <span class="status-dot"></span>
          {{ statusText }}
        </div>
      </div>
      <el-switch
        v-if="installed"
        class="app-toggle"
        :model-value="app.enabled"
        :loading="busy"
        @update:model-value="(value: boolean | string | number) => emit('toggle', value)"
      />
    </div>

    <div class="app-desc">{{ t(app.descKey) }}</div>

    <div class="app-actions">
      <div class="app-actions-left">
        <el-button v-if="building" disabled>
          {{ t('appCenter.availability.building') }}
        </el-button>
        <template v-else-if="installed">
          <el-button v-if="hasSettings" class="settings-button" @click="emit('settings')">
            {{ t('appCenter.settings') }}
          </el-button>
          <el-button class="uninstall-button" :loading="busy" @click="emit('uninstall')">
            {{ t('appCenter.uninstall') }}
          </el-button>
        </template>
        <el-button v-else type="primary" :loading="busy" @click="emit('install')">
          {{ t('appCenter.install') }}
        </el-button>
      </div>
      <div class="app-actions-right">
        <el-button
          v-if="installed"
          type="primary"
          :disabled="!app.enabled"
          @click="emit('open')"
        >
          {{ t('appCenter.open') }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.app-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 168px;
  padding: 16px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-lg);
  background: var(--desk-surface-content);
  transition:
    border-color var(--desk-motion-fast) var(--desk-motion-ease),
    box-shadow var(--desk-motion-fast) var(--desk-motion-ease);
}

.app-card:hover {
  border-color: var(--desk-border-strong);
  box-shadow: var(--desk-shadow);
}

.app-card-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* 启用开关固定在卡片右上角 */
.app-toggle {
  flex-shrink: 0;
  align-self: flex-start;
  margin-top: 2px;
}

.app-icon {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: var(--desk-radius-lg);
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--desk-icon-lg);
}

/* 建设中应用图标降低饱和度，但不整体禁用 */
.app-card.is-building .app-icon {
  background: var(--desk-bg-elevated);
  color: var(--desk-text-secondary);
}

.app-meta {
  flex: 1;
  min-width: 0;
}

.app-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.app-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--desk-text);
  font-size: var(--desk-font-md);
  font-weight: 600;
}

.app-category {
  flex-shrink: 0;
  padding: 1px 6px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-sm);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 16px;
}

/* 状态：圆点 + 文案，颜色只做辅助 */
.app-status {
  margin-top: 5px;
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.status-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.app-status.active {
  color: var(--desk-success);
}

.app-status.building {
  color: var(--desk-warning);
}

/* 描述固定两行，避免不同长度导致卡片高度参差 */
.app-desc {
  flex: 1;
  min-height: 40px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  line-height: 1.6;
}

/* 卡片脚：左侧设置 / 安装 / 卸载，右下角打开；贴边铺满卡片底部 */
.app-actions {
  margin: auto -16px -16px;
  padding: 7px 14px;
  border-top: 1px solid var(--desk-border);
  border-radius: 0 0 var(--desk-radius-lg) var(--desk-radius-lg);
  background: var(--desk-surface-sidebar);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* 脚部按钮紧凑化，避免按钮高度撑高整条操作栏 */
.app-actions :deep(.el-button) {
  height: var(--desk-control-xs);
  padding: 0 10px;
  border-radius: var(--desk-radius-sm);
  font-size: var(--desk-font-xs);
}

.app-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.app-actions-left,
.app-actions-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 设置：中性次级按钮，透明底 + 常规描边，弱于右侧主操作 */
.settings-button {
  border-color: var(--desk-border);
  background: transparent;
  color: var(--desk-text-secondary);
}

.settings-button:hover {
  border-color: var(--desk-input-border-hover);
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

/* 卸载：危险操作，常态即用危险色区分，悬浮时加深底色 */
.uninstall-button {
  border-color: color-mix(in srgb, var(--desk-danger) 30%, var(--desk-border));
  background: color-mix(in srgb, var(--desk-danger) 4%, transparent);
  color: color-mix(in srgb, var(--desk-danger) 82%, var(--desk-text));
}

.uninstall-button:hover {
  border-color: color-mix(in srgb, var(--desk-danger) 42%, var(--desk-border));
  background: color-mix(in srgb, var(--desk-danger) 10%, transparent);
  color: var(--desk-danger);
}

/* 打开：卡片唯一主操作（全局实心主按钮），加粗文案强化优先级 */
.app-actions-right :deep(.el-button--primary) {
  font-weight: 600;
}
</style>
