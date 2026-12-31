<script setup lang="ts">
/*
 * 设置 - 电脑操控权限：展示 Computer Use 依赖的屏幕录制 / 辅助功能授权状态，
 * 并提供打开系统授权面板与重新检测入口（仅 macOS 需要授权）。
 * @author xuxueli 2027-01-01
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import type {
  ComputerPermissionKind,
  ComputerPermissionState,
  ComputerPermissionStatus
} from '@modules/plugin/computer/shared'

const status = ref<ComputerPermissionStatus | null>(null)
const loading = ref(false)

/* 权限项：类型与文案 key */
const PERMISSION_ITEMS: Array<{ kind: ComputerPermissionKind; labelKey: string }> = [
  { kind: 'screen', labelKey: 'settings.computerPermissionScreen' },
  { kind: 'accessibility', labelKey: 'settings.computerPermissionAccessibility' }
]

/* 查询当前权限状态 */
async function refresh(): Promise<void> {
  loading.value = true
  try {
    status.value = await api.computer.getPermissionStatus()
  } finally {
    loading.value = false
  }
}

/* 打开对应系统授权面板 */
async function openSettings(kind: ComputerPermissionKind): Promise<void> {
  await api.computer.openPermissionSettings(kind)
}

/* 从系统设置返回窗口时自动刷新授权状态 */
function onWindowFocus(): void {
  void refresh()
}

onMounted(() => {
  void refresh()
  window.addEventListener('focus', onWindowFocus)
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', onWindowFocus)
})

/* 权限项状态文案 */
function stateLabel(state: ComputerPermissionState | undefined): string {
  return t(`settings.computerPermissionState.${state ?? 'unknown'}`)
}

/* 状态标签类型 */
function stateTone(state: ComputerPermissionState | undefined): 'success' | 'danger' | 'warning' | 'info' {
  if (state === 'granted') {
    return 'success'
  }
  if (state === 'denied' || state === 'restricted') {
    return 'danger'
  }
  if (state === 'not-determined') {
    return 'warning'
  }
  return 'info'
}

/* 是否需要显示 mac 授权引导 */
const showPermission = computed(() => status.value?.required === true)
</script>

<template>
  <div class="computer-permission">
    <div class="settings-block-title">{{ t('settings.computerPermissionTitle') }}</div>
    <div class="settings-block-tip computer-permission-tip">
      {{ t('settings.computerPermissionTip') }}
    </div>

    <div v-if="status" class="permission-card">
      <template v-if="showPermission">
        <div class="permission-identity">
          <span v-if="!status.devMode">{{ t('settings.computerPermissionApp', [status.appName]) }}</span>
          <span v-else class="permission-dev">{{ t('settings.computerPermissionDev') }}</span>
        </div>

        <div v-for="item in PERMISSION_ITEMS" :key="item.kind" class="permission-row">
          <span class="permission-label">{{ t(item.labelKey) }}</span>
          <el-tag size="small" :type="stateTone(status[item.kind])">
            {{ stateLabel(status[item.kind]) }}
          </el-tag>
          <el-button
            v-if="status[item.kind] !== 'granted'"
            size="small"
            type="primary"
            plain
            @click="openSettings(item.kind)"
          >
            {{ t('settings.computerPermissionOpen') }}
          </el-button>
        </div>

        <div class="permission-foot">
          <span
            class="permission-hint"
            :class="{ ready: status.ready }"
          >
            {{
              status.ready
                ? t('settings.computerPermissionReady')
                : t('settings.computerPermissionRequired')
            }}
          </span>
          <el-button size="small" :loading="loading" @click="refresh">
            {{ t('settings.computerPermissionRecheck') }}
          </el-button>
        </div>
        <div v-if="!status.ready" class="permission-restart">
          {{ t('settings.computerPermissionRestart') }}
        </div>
      </template>
      <div v-else class="permission-hint ready">
        {{ t('settings.computerPermissionNoNeed') }}
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@modules/common/renderer/styles/settingsBlock.scss';

.computer-permission {
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--desk-border);
}

.computer-permission-tip {
  margin-bottom: 16px;
}

.permission-card {
  padding: 14px 16px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-bg-elevated);
}

.permission-identity {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
}

.permission-dev {
  padding: 1px 6px;
  border-radius: var(--desk-radius-sm);
  background: var(--desk-primary-soft);
  color: var(--desk-text);
  font-size: var(--desk-font-xs);
}

.permission-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
}

.permission-row + .permission-row {
  margin-top: 8px;
}

.permission-label {
  width: 150px;
  flex-shrink: 0;
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
}

.permission-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--desk-border);
}

.permission-hint {
  font-size: var(--desk-font-xs);
  color: var(--el-color-danger);
}

.permission-hint.ready {
  color: var(--el-color-success);
}

.permission-restart {
  margin-top: 8px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}
</style>
