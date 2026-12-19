<script setup lang="ts">
/*
 * 时间戳工具：当前时间、时间戳转日期、日期转时间戳。
 * @author xuxueli 2026-11-29
 */
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, toRef, watch } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import {
  formatLocal,
  parseTimestamp,
  timestampInfo,
  timestampOf,
  type TimestampUnit
} from '../../utils/timestamp'
import { toolboxState } from '../../store'
import CopyButton from '../CopyButton.vue'
import SegmentedControl from '../SegmentedControl.vue'

/* 当前时间与定时器 */
const now = ref(new Date())
let clockTimer = 0

/* 时间戳 → 日期：绑到工具箱状态，离开页面后再返回仍保留 */
const unit = toRef(toolboxState.timestamp, 'unit')
const timestampInput = toRef(toolboxState.timestamp, 'timestampInput')

/* 日期 → 时间戳：日期面板统一用 Date 承载，避免字符串时区歧义 */
const datetimeInput = toRef(toolboxState.timestamp, 'datetimeInput')

/* 单位选项 */
const unitOptions = computed(() => [
  { value: 'seconds', label: t('toolbox.timestamp.seconds') },
  { value: 'milliseconds', label: t('toolbox.timestamp.milliseconds') }
])

/* 当前时间展示 */
const currentMs = computed(() => timestampOf(now.value, 'milliseconds'))
const currentSeconds = computed(() => timestampOf(now.value, 'seconds'))
const currentLocal = computed(() => formatLocal(now.value))

/* 时间戳解析结果 */
const parsedDate = computed(() =>
  parseTimestamp(timestampInput.value, unit.value as TimestampUnit)
)
const parsedInfo = computed(() => (parsedDate.value ? timestampInfo(parsedDate.value) : null))

/* 切换单位时按等价时刻换算输入，避免同一数字被重新解释成另一个日期 */
watch(unit, (_next, previous) => {
  const raw = timestampInput.value.trim()
  const value = Number(raw)
  if (!raw || !Number.isFinite(value)) {
    return
  }
  const converted = previous === 'seconds' ? value * 1000 : value / 1000
  timestampInput.value = String(Math.round(converted))
})

/* 日期解析结果 */
const parsedDatetime = computed(() => datetimeInput.value)
const datetimeSeconds = computed(() =>
  parsedDatetime.value ? timestampOf(parsedDatetime.value, 'seconds') : ''
)
const datetimeMilliseconds = computed(() =>
  parsedDatetime.value ? timestampOf(parsedDatetime.value, 'milliseconds') : ''
)

/* 定时刷新当前时间：仅在页面激活时运行 */
function startClock(): void {
  if (clockTimer) {
    return
  }
  now.value = new Date()
  clockTimer = window.setInterval(() => {
    now.value = new Date()
  }, 1000)
}

function stopClock(): void {
  window.clearInterval(clockTimer)
  clockTimer = 0
}

/* 填入当前时间 */
function useCurrentTimestamp(): void {
  timestampInput.value = timestampOf(now.value, unit.value as TimestampUnit)
}

function useCurrentDatetime(): void {
  datetimeInput.value = new Date(now.value)
}

onMounted(startClock)
onActivated(startClock)
onDeactivated(stopClock)
onBeforeUnmount(stopClock)
</script>

<template>
  <div class="toolbox-tool timestamp-tool">
    <div class="timestamp-scroll">
      <section class="timestamp-current">
        <div class="timestamp-current-head">
          <span class="timestamp-current-label">{{ t('toolbox.timestamp.current') }}</span>
          <span class="toolbox-badge">{{ t('toolbox.timestamp.currentHint') }}</span>
        </div>
        <div class="timestamp-current-value">{{ currentMs }}</div>
        <div class="timestamp-current-local">{{ currentLocal }}</div>
        <div class="timestamp-current-actions">
          <span class="timestamp-inline-label">{{ t('toolbox.timestamp.milliseconds') }}</span>
          <CopyButton :text="currentMs" compact />
          <span class="timestamp-inline-label">{{ t('toolbox.timestamp.seconds') }}</span>
          <CopyButton :text="currentSeconds" compact />
        </div>
      </section>

      <section class="timestamp-card">
        <header class="timestamp-card-head">
          <span class="timestamp-card-title">{{ t('toolbox.timestamp.toDate') }}</span>
        </header>
        <div class="timestamp-controls">
          <span class="toolbox-muted timestamp-inline-label">{{ t('toolbox.timestamp.unit') }}</span>
          <SegmentedControl v-model="unit" :options="unitOptions" />
          <button class="toolbox-button" type="button" @click="useCurrentTimestamp">
            {{ t('toolbox.timestamp.now') }}
          </button>
        </div>
        <input
          v-model="timestampInput"
          class="toolbox-input"
          inputmode="numeric"
          spellcheck="false"
          :placeholder="t('toolbox.timestamp.timestampPlaceholder')"
        />
        <div v-if="parsedInfo" class="timestamp-results">
          <div class="toolbox-result-row">
            <span class="toolbox-result-label">{{ t('toolbox.timestamp.local') }}</span>
            <span class="toolbox-result-value">{{ parsedInfo.local }}</span>
            <CopyButton :text="parsedInfo.local" compact />
          </div>
          <div class="toolbox-result-row">
            <span class="toolbox-result-label">{{ t('toolbox.timestamp.utc') }}</span>
            <span class="toolbox-result-value">{{ parsedInfo.utc }}</span>
            <CopyButton :text="parsedInfo.utc" compact />
          </div>
          <div class="toolbox-result-row">
            <span class="toolbox-result-label">{{ t('toolbox.timestamp.iso') }}</span>
            <span class="toolbox-result-value">{{ parsedInfo.iso }}</span>
            <CopyButton :text="parsedInfo.iso" compact />
          </div>
        </div>
        <p v-else-if="timestampInput.trim()" class="timestamp-hint">
          {{ t('toolbox.timestamp.invalid') }}
        </p>
        <p v-else class="timestamp-hint">{{ t('toolbox.timestamp.emptyHint') }}</p>
      </section>

      <section class="timestamp-card">
        <header class="timestamp-card-head">
          <span class="timestamp-card-title">{{ t('toolbox.timestamp.toTimestamp') }}</span>
          <button class="toolbox-button" type="button" @click="useCurrentDatetime">
            {{ t('toolbox.timestamp.now') }}
          </button>
        </header>
        <el-date-picker
          v-model="datetimeInput"
          class="timestamp-picker"
          type="datetime"
          format="YYYY-MM-DD HH:mm:ss"
          popper-class="timestamp-picker-popper"
          :placeholder="t('toolbox.timestamp.datetimePlaceholder')"
        />
        <div v-if="parsedDatetime" class="timestamp-results">
          <div class="toolbox-result-row">
            <span class="toolbox-result-label">{{ t('toolbox.timestamp.secondsResult') }}</span>
            <span class="toolbox-result-value">{{ datetimeSeconds }}</span>
            <CopyButton :text="datetimeSeconds" compact />
          </div>
          <div class="toolbox-result-row">
            <span class="toolbox-result-label">
              {{ t('toolbox.timestamp.millisecondsResult') }}
            </span>
            <span class="toolbox-result-value">{{ datetimeMilliseconds }}</span>
            <CopyButton :text="datetimeMilliseconds" compact />
          </div>
        </div>
        <p v-else class="timestamp-hint">{{ t('toolbox.timestamp.emptyHint') }}</p>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.timestamp-tool {
  overflow: hidden;
}

.timestamp-scroll {
  flex: 1;
  min-height: 0;
  /* 三个模块纵向排列，整体宽度占工具区 60% */
  width: 60%;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.timestamp-current,
.timestamp-card {
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-elevated);
}

.timestamp-current {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.timestamp-current-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.timestamp-current-label {
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
}

.timestamp-current-value {
  margin-top: 4px;
  color: var(--desk-text);
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-xl);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.timestamp-current-local {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.timestamp-current-actions {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.timestamp-card {
  padding: 12px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.timestamp-card-head {
  min-height: 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.timestamp-card-title {
  color: var(--desk-text);
  font-size: var(--desk-font-xs);
  font-weight: 600;
}

.timestamp-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.timestamp-inline-label {
  font-size: var(--desk-font-2xs);
}

/* 日期时间选择：输入框与工具内其它输入框保持一致 */
.timestamp-picker.el-date-editor {
  width: 100%;
}

.timestamp-picker :deep(.el-input__wrapper) {
  height: var(--desk-control-sm);
  padding: 0 10px;
  border-radius: var(--desk-radius-sm);
  background: var(--desk-surface-elevated);
  box-shadow: 0 0 0 1px var(--desk-border) inset;
}

.timestamp-picker :deep(.el-input__inner) {
  font-size: var(--desk-font-xs);
}

/* 日期面板：teleport 到 body，按 popper-class 限定作用域；只影响本工具的选择面板 */
:global(.timestamp-picker-popper.el-popper) {
  border-radius: var(--desk-radius-md);
  border-color: var(--desk-border);
  box-shadow: var(--desk-shadow);
}

:global(.timestamp-picker-popper .el-picker-panel) {
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-elevated);
  color: var(--desk-text);
  font-size: var(--desk-font-xs);
}

:global(.timestamp-picker-popper .el-date-table td),
:global(.timestamp-picker-popper .el-time-spinner__item),
:global(.timestamp-picker-popper .el-picker-panel__icon-btn) {
  font-size: var(--desk-font-xs);
}

:global(.timestamp-picker-popper .el-date-table td.available:hover),
:global(.timestamp-picker-popper .el-time-spinner__item:hover) {
  background: var(--desk-primary-soft);
}

.timestamp-results {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.timestamp-hint {
  margin: 0;
  padding: 6px 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}
</style>
