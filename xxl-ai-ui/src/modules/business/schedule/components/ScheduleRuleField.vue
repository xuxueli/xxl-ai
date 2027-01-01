<!--
  定时任务 Cron 字段编辑面板
  @author xxl-ai 2026-01-01
-->
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import {
  SCHEDULE_FIELD_META,
  createScheduleField,
  type ScheduleField,
  type ScheduleFieldKey,
  type ScheduleFieldMode
} from '../utils/rule'

const props = defineProps<{ modelValue: ScheduleField; fieldKey: ScheduleFieldKey }>()
const emit = defineEmits<{ 'update:modelValue': [ScheduleField] }>()

const meta = computed(() => SCHEDULE_FIELD_META[props.fieldKey])
const mode = computed(() => props.modelValue.mode)

const modeOptions = computed(() => {
  const options = [
    { label: t('business.schedule.rule.mode.any'), value: 'any' },
    { label: t('business.schedule.rule.mode.values'), value: 'values' }
  ]
  if (props.fieldKey !== 'day' && props.fieldKey !== 'weekday') {
    options.push({ label: t('business.schedule.rule.mode.range'), value: 'range' })
  }
  if (['month', 'hour', 'minute', 'second'].includes(props.fieldKey)) {
    options.push({ label: t('business.schedule.rule.mode.step'), value: 'step' })
  }
  return options
})

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

const options = computed(() => {
  const items: { value: number; label: string }[] = []
  if (props.fieldKey === 'year') {
    const currentYear = new Date().getFullYear()
    const years = new Set<number>()
    for (let value = currentYear; value <= currentYear + 10; value += 1) {
      years.add(value)
    }
    for (const value of props.modelValue.values) {
      if (value > 0) years.add(value)
    }
    return [...years].sort((a, b) => a - b).map((value) => ({ value, label: String(value) }))
  }
  if (props.fieldKey === 'weekday') {
    for (let value = 1; value <= 7; value += 1) {
      items.push({
        value,
        label: t(`business.schedule.rule.weekLabel` as never, [t(`business.schedule.rule.weekday.${value}` as never)])
      })
    }
    return items
  }
  for (let value = meta.value.min; value <= meta.value.max; value += 1) {
    items.push({ value, label: pad(value) })
  }
  if (meta.value.allowLastDay) {
    items.push({ value: 0, label: t('business.schedule.rule.dayLast') })
  }
  return items
})

function patch(partial: Partial<ScheduleField>): void {
  emit('update:modelValue', { ...props.modelValue, ...partial })
}

function onModeChange(nextMode: ScheduleFieldMode): void {
  emit('update:modelValue', createScheduleField(props.fieldKey, nextMode))
}

function toggleValue(value: number): void {
  const selected = props.modelValue.values.includes(value)
  const values = selected
    ? props.modelValue.values.filter((item) => item !== value)
    : [...props.modelValue.values, value]
  if (values.length === 0) return
  patch({ values: values.sort((a, b) => a - b) })
}

function onFromChange(value: number | undefined): void {
  patch({ from: value ?? meta.value.min, to: Math.max(props.modelValue.to, value ?? meta.value.min) })
}

function onToChange(value: number | undefined): void {
  patch({ to: value ?? meta.value.max, from: Math.min(props.modelValue.from, value ?? meta.value.max) })
}
</script>

<template>
  <div class="rule-field-panel">
    <el-segmented
      :model-value="mode"
      :options="modeOptions"
      size="small"
      @update:model-value="(value: string | number | boolean | undefined) => onModeChange(value as ScheduleFieldMode)"
    />
    <div v-if="mode === 'values'" class="rule-chips">
      <button
        v-for="item in options"
        :key="item.value"
        type="button"
        class="rule-chip"
        :class="{ 'is-active': modelValue.values.includes(item.value) }"
        @click="toggleValue(item.value)"
      >
        {{ item.label }}
      </button>
    </div>
    <div v-else-if="mode === 'range'" class="rule-panel-line">
      <el-input-number :model-value="modelValue.from" :min="meta.min" :max="meta.max" controls-position="right" class="rule-panel-number" @update:model-value="onFromChange" />
      <span class="rule-panel-sep">{{ t('business.schedule.rule.rangeSeparator') }}</span>
      <el-input-number :model-value="modelValue.to" :min="meta.min" :max="meta.max" controls-position="right" class="rule-panel-number" @update:model-value="onToChange" />
    </div>
    <div v-else-if="mode === 'step'" class="rule-panel-line">
      <span class="rule-panel-sep">{{ t('business.schedule.rule.stepPrefix') }}</span>
      <el-input-number :model-value="modelValue.from" :min="meta.min" :max="meta.max" controls-position="right" class="rule-panel-number" @update:model-value="(value: number | undefined) => patch({ from: value ?? meta.min })" />
      <span class="rule-panel-sep">{{ t('business.schedule.rule.stepUnit') }}</span>
      <el-input-number :model-value="modelValue.step" :min="1" :max="meta.max - meta.min + 1" controls-position="right" class="rule-panel-number" @update:model-value="(value: number | undefined) => patch({ step: value ?? 1 })" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.rule-field-panel {
  padding: 10px;
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}
.rule-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 132px;
  margin-top: 10px;
  overflow-y: auto;
}
.rule-chip {
  min-width: 32px;
  padding: 2px 9px;
  border: 1px solid var(--el-border-color);
  border-radius: 999px;
  background: transparent;
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  &:hover,
  &.is-active {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
  &.is-active {
    background: var(--el-color-primary-light-9);
  }
}
.rule-panel-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.rule-panel-number {
  width: 104px;
}
.rule-panel-sep {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
</style>
