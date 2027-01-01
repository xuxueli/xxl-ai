<!--
  定时任务触发规则：只读表达式 + 点击展开配置面板 + 未来触发预览
  @author xxl-ai 2026-01-01
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import {
  createScheduleField,
  formatScheduleExpression,
  isValidScheduleExpression,
  nextRunTimes,
  normalizeScheduleExpression,
  parseScheduleExpression,
  singleScheduleValue,
  SCHEDULE_DEFAULT_EXPRESSION,
  type ScheduleField,
  type ScheduleFieldKey,
  type ScheduleRule
} from '../utils/rule'
import { formatDateTime } from '../utils/time'
import { describeScheduleExpression } from '../utils/ruleText'
import { scheduleIntervalUnitOf, scheduleModeOf, scheduleTimeOf, type ScheduleMode, type ScheduleTime } from '../utils/ruleShape'
import ScheduleRuleField from './ScheduleRuleField.vue'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()

const MODES: ScheduleMode[] = ['once', 'interval', 'cycle', 'cron']
type CycleType = 'daily' | 'weekly' | 'monthly'
const CYCLE_TYPES: CycleType[] = ['daily', 'weekly', 'monthly']
const CRON_FIELD_ORDER: ScheduleFieldKey[] = ['second', 'minute', 'hour', 'day', 'month', 'weekday', 'year']
const DEFAULT_TIME: ScheduleTime = { hour: 9, minute: 0, second: 0 }
const DEFAULT_RULE = parseScheduleExpression(SCHEDULE_DEFAULT_EXPRESSION) as ScheduleRule

const opened = ref(false)
let lastEmitted = props.modelValue

const invalid = computed(() => !isValidScheduleExpression(props.modelValue))

/* 向上同步规范化后的表达式 */
function emitExpression(expression: string): void {
  lastEmitted = expression
  emit('update:modelValue', expression)
}

const rule = computed<ScheduleRule>({
  get: () => parseScheduleExpression(props.modelValue) ?? DEFAULT_RULE,
  set: (value) => emitExpression(formatScheduleExpression(value))
})

function anyField(key: ScheduleFieldKey): ScheduleField {
  return createScheduleField(key, 'any')
}
function valuesField(key: ScheduleFieldKey, values: number[]): ScheduleField {
  return { ...createScheduleField(key, 'values'), values }
}
function stepField(key: ScheduleFieldKey, from: number, step: number): ScheduleField {
  return { ...createScheduleField(key, 'step'), from, step }
}
function withTime(current: ScheduleRule, time: ScheduleTime): ScheduleRule {
  return {
    ...current,
    hour: valuesField('hour', [time.hour]),
    minute: valuesField('minute', [time.minute]),
    second: valuesField('second', [time.second])
  }
}
function pad(value: number): string {
  return String(value).padStart(2, '0')
}

const view = ref<ScheduleMode>(scheduleModeOf(rule.value))
watch(
  () => props.modelValue,
  (value) => {
    if (value === lastEmitted) return
    lastEmitted = value
    view.value = scheduleModeOf(rule.value)
  }
)

const modeOptions = computed(() => MODES.map((value) => ({ value, label: t(`business.schedule.rule.triggerMode.${value}` as never) })))

function defaultOnceDate(time: ScheduleTime): [number, number, number] {
  const now = new Date()
  const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), time.hour, time.minute, time.second)
  if (candidate.getTime() <= now.getTime()) candidate.setDate(candidate.getDate() + 1)
  return [candidate.getFullYear(), candidate.getMonth() + 1, candidate.getDate()]
}

/* 切换规则形态（单次 / 间隔 / 循环 / Cron），按当前时间自动生成对应表达式 */
function applyMode(next: ScheduleMode): void {
  view.value = next
  if (next === 'cron') return
  const current = rule.value
  if (next === 'interval') {
    rule.value = {
      ...current,
      year: anyField('year'),
      month: anyField('month'),
      day: anyField('day'),
      weekday: anyField('weekday'),
      hour: anyField('hour'),
      minute: stepField('minute', 0, 30),
      second: valuesField('second', [0])
    }
    return
  }
  const time = scheduleTimeOf(current) ?? DEFAULT_TIME
  if (next === 'cycle') {
    rule.value = withTime({ ...current, year: anyField('year'), month: anyField('month'), day: anyField('day'), weekday: anyField('weekday') }, time)
    return
  }
  const [year, month, day] = defaultOnceDate(time)
  rule.value = withTime(
    { ...current, year: valuesField('year', [year]), month: valuesField('month', [month]), day: valuesField('day', [day]), weekday: anyField('weekday') },
    time
  )
}

const mode = computed({
  get: () => view.value,
  set: (value: ScheduleMode) => applyMode(value)
})

const summary = computed(() => describeScheduleExpression(props.modelValue))
const previewRuns = computed(() => nextRunTimes(props.modelValue, 5))
const timeParts = computed(() => scheduleTimeOf(rule.value) ?? DEFAULT_TIME)

function setTimePart(part: 'hour' | 'minute' | 'second', value: number | undefined): void {
  rule.value = withTime(rule.value, { ...timeParts.value, [part]: value ?? 0 })
}

const cycleType = computed<CycleType>({
  get: () => (rule.value.weekday.mode !== 'any' ? 'weekly' : rule.value.day.mode !== 'any' ? 'monthly' : 'daily'),
  set: (value: CycleType) => applyCycleType(value)
})
const cycleTypeOptions = computed(() => CYCLE_TYPES.map((value) => ({ value, label: t(`business.schedule.rule.cycle.${value}` as never) })))

/* 切换循环类型（每天 / 每周 / 每月）并重建日期字段 */
function applyCycleType(next: CycleType): void {
  const current = rule.value
  const time = scheduleTimeOf(current) ?? DEFAULT_TIME
  if (next === 'daily') {
    rule.value = withTime({ ...current, year: anyField('year'), month: anyField('month'), day: anyField('day'), weekday: anyField('weekday') }, time)
    return
  }
  if (next === 'weekly') {
    const weekday = singleScheduleValue(current.weekday) ?? 1
    rule.value = withTime({ ...current, year: anyField('year'), month: anyField('month'), day: anyField('day'), weekday: valuesField('weekday', [weekday]) }, time)
    return
  }
  const day = singleScheduleValue(current.day)
  rule.value = withTime({ ...current, year: anyField('year'), month: anyField('month'), day: valuesField('day', [day && day > 0 ? day : 1]), weekday: anyField('weekday') }, time)
}

const cycleWeekday = computed(() => singleScheduleValue(rule.value.weekday) ?? 1)
function selectCycleWeekday(value: number): void {
  rule.value = { ...rule.value, weekday: valuesField('weekday', [value]) }
}
const cycleDay = computed({
  get: () => {
    const day = singleScheduleValue(rule.value.day)
    return day && day > 0 ? day : 1
  },
  set: (value: number | undefined) => {
    const day = Math.min(31, Math.max(1, Math.floor(value ?? 1)))
    rule.value = { ...rule.value, day: valuesField('day', [day]) }
  }
})

const onceDate = computed({
  get: () => {
    const year = singleScheduleValue(rule.value.year)
    const month = singleScheduleValue(rule.value.month)
    const day = singleScheduleValue(rule.value.day)
    if (year === null || month === null || day === null || day === 0) return ''
    return `${year}-${pad(month)}-${pad(day)}`
  },
  set: (value: string | null) => {
    const matched = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null
    if (!matched) return
    const current = rule.value
    const time = scheduleTimeOf(current) ?? DEFAULT_TIME
    rule.value = withTime(
      {
        ...current,
        year: valuesField('year', [Number(matched[1])]),
        month: valuesField('month', [Number(matched[2])]),
        day: valuesField('day', [Number(matched[3])]),
        weekday: anyField('weekday')
      },
      time
    )
  }
})

function isPastDate(date: Date): boolean {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return date.getTime() < today.getTime()
}

const cronText = computed({
  get: () => props.modelValue,
  set: (value: string) => emitExpression(value)
})
/* 规范化手工输入的 Cron 表达式，非法时还原 */
function normalizeCronText(): void {
  const expression = normalizeScheduleExpression(props.modelValue)
  if (expression && expression !== props.modelValue) emitExpression(expression)
}

const intervalUnit = computed(() => scheduleIntervalUnitOf(rule.value))
const intervalValue = computed(() => (intervalUnit.value === 'hour' ? rule.value.hour.step : rule.value.minute.step))
const intervalUnitOptions = computed(() => [
  { label: t('business.schedule.rule.unit.minute'), value: 'minute' },
  { label: t('business.schedule.rule.unit.hour'), value: 'hour' }
])

function applyInterval(unit: 'minute' | 'hour', value: number): void {
  const max = unit === 'hour' ? 23 : 59
  const step = Math.min(max, Math.max(1, Math.floor(value)))
  rule.value = {
    ...rule.value,
    year: anyField('year'),
    month: anyField('month'),
    day: anyField('day'),
    weekday: anyField('weekday'),
    hour: unit === 'hour' ? stepField('hour', 0, step) : anyField('hour'),
    minute: unit === 'hour' ? valuesField('minute', [0]) : stepField('minute', 0, step),
    second: valuesField('second', [0])
  }
}
const intervalValueModel = computed({
  get: () => intervalValue.value,
  set: (value: number | undefined) => applyInterval(intervalUnit.value, value ?? 1)
})

const activeField = ref<ScheduleFieldKey>('second')
const cronTokens = computed<Record<ScheduleFieldKey, string>>(() => {
  const parts = formatScheduleExpression(rule.value).split(' ')
  return {
    second: parts[0] || '*',
    minute: parts[1] || '*',
    hour: parts[2] || '*',
    day: parts[3] || '*',
    month: parts[4] || '*',
    weekday: parts[5] || '*',
    year: parts[6] || '*'
  }
})
function updateField(key: ScheduleFieldKey, field: ScheduleField): void {
  rule.value = { ...rule.value, [key]: field }
}
</script>

<template>
  <el-popover v-model:visible="opened" trigger="click" placement="bottom-start" :width="420" :show-arrow="false" popper-class="schedule-rule-popover">
    <template #reference>
      <div class="rule-trigger" :class="{ 'is-open': opened }" :title="t('business.schedule.rule.triggerTip')">
        <div class="rule-trigger-main">
          <span class="rule-trigger-cron">{{ modelValue }}</span>
          <span class="rule-trigger-summary">{{ summary }}</span>
        </div>
        <el-icon class="rule-trigger-icon"><ArrowDown /></el-icon>
      </div>
    </template>
    <div class="rule-panel">
      <div class="rule-head">
        <el-segmented v-model="mode" :options="modeOptions" size="small" />
      </div>
      <div v-if="invalid" class="rule-invalid">{{ t('business.schedule.rule.invalid') }}</div>
      <div class="rule-body">
        <div v-if="view === 'interval'" class="rule-line">
          <span class="rule-line-label">{{ t('business.schedule.rule.intervalEvery') }}</span>
          <el-input-number v-model="intervalValueModel" :min="1" :max="intervalUnit === 'hour' ? 23 : 59" controls-position="right" class="rule-line-number" />
          <el-segmented
            :model-value="intervalUnit"
            :options="intervalUnitOptions"
            size="small"
            @update:model-value="(unit: string | number | boolean | undefined) => applyInterval(unit as 'minute' | 'hour', intervalValue)"
          />
        </div>
        <template v-else-if="view === 'once'">
          <div class="rule-line">
            <span class="rule-line-label">{{ t('business.schedule.rule.date') }}</span>
            <el-date-picker v-model="onceDate" type="date" format="YYYY-MM-DD" value-format="YYYY-MM-DD" :clearable="false" :teleported="false" :disabled-date="isPastDate" class="rule-date-picker" />
          </div>
        </template>
        <template v-else-if="view === 'cycle'">
          <div class="rule-line">
            <span class="rule-line-label">{{ t('business.schedule.rule.cycle.type') }}</span>
            <el-segmented v-model="cycleType" :options="cycleTypeOptions" size="small" />
          </div>
          <div v-if="cycleType === 'weekly'" class="rule-line">
            <span class="rule-line-label">{{ t('business.schedule.rule.weekdays') }}</span>
            <div class="cycle-weekdays">
              <button v-for="value in 7" :key="value" type="button" class="cycle-weekday" :class="{ 'is-active': cycleWeekday === value }" @click="selectCycleWeekday(value)">
                {{ t('business.schedule.rule.weekLabel', [t(`business.schedule.rule.weekday.${value}` as never)]) }}
              </button>
            </div>
          </div>
          <div v-if="cycleType === 'monthly'" class="rule-line">
            <span class="rule-line-label">{{ t('business.schedule.rule.monthDays') }}</span>
            <el-input-number v-model="cycleDay" :min="1" :max="31" :controls="false" class="rule-time-unit cycle-day" />
            <span class="rule-suffix">{{ t('business.schedule.rule.dayUnit') }}</span>
          </div>
        </template>
        <template v-else>
          <div class="rule-line">
            <span class="rule-line-label">{{ t('business.schedule.rule.cronExpression') }}</span>
            <el-input v-model="cronText" class="rule-cron-input" :placeholder="t('business.schedule.rule.cronPlaceholder')" @blur="normalizeCronText" />
          </div>
          <div class="rule-hint">{{ t('business.schedule.rule.cronTip') }}</div>
          <div class="cron-builder" :class="{ 'is-disabled': invalid }">
            <div class="cron-grid">
              <button v-for="key in CRON_FIELD_ORDER" :key="key" type="button" class="cron-cell" :class="{ 'is-active': activeField === key, 'is-any': cronTokens[key] === '*' }" :title="cronTokens[key]" :disabled="invalid" @click="activeField = key">
                <span class="cron-cell-value">{{ cronTokens[key] }}</span>
                <span class="cron-cell-label">{{ t(`business.schedule.rule.fields.${key}` as never) }}</span>
              </button>
            </div>
            <ScheduleRuleField :key="activeField" :field-key="activeField" :model-value="rule[activeField]" @update:model-value="(field: ScheduleField) => updateField(activeField, field)" />
          </div>
        </template>
        <div v-if="view === 'once' || view === 'cycle'" class="rule-line">
          <span class="rule-line-label">{{ t('business.schedule.rule.time') }}</span>
          <div class="rule-time">
            <el-input-number :model-value="timeParts.hour" :min="0" :max="23" :controls="false" class="rule-time-unit" @update:model-value="(value: number | undefined) => setTimePart('hour', value)" />
            <span class="rule-time-sep">:</span>
            <el-input-number :model-value="timeParts.minute" :min="0" :max="59" :controls="false" class="rule-time-unit" @update:model-value="(value: number | undefined) => setTimePart('minute', value)" />
            <span class="rule-time-sep">:</span>
            <el-input-number :model-value="timeParts.second" :min="0" :max="59" :controls="false" class="rule-time-unit" @update:model-value="(value: number | undefined) => setTimePart('second', value)" />
          </div>
        </div>
      </div>
      <div class="rule-preview">
        <span class="rule-preview-label">{{ t('business.schedule.rule.nextRuns') }}</span>
        <div v-if="previewRuns.length === 0" class="rule-preview-empty">{{ t('business.schedule.rule.previewEmpty') }}</div>
        <div v-else class="rule-preview-list">
          <span v-for="item in previewRuns" :key="item" class="rule-preview-chip">{{ formatDateTime(item) }}</span>
        </div>
      </div>
    </div>
  </el-popover>
</template>

<style scoped lang="scss">
.rule-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 5px 11px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
  cursor: pointer;
  box-sizing: border-box;
  &:hover,
  &.is-open {
    border-color: var(--el-color-primary);
  }
}
.rule-trigger-main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  flex: 1;
  min-width: 0;
}
.rule-trigger-cron {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: monospace;
  font-size: 13px;
  color: var(--el-text-color-primary);
}
.rule-trigger-summary {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.rule-trigger-icon {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.rule-panel {
  margin: -12px;
}
.rule-head {
  padding: 12px 12px 0;
}
.rule-invalid {
  padding: 8px 12px 0;
  font-size: 13px;
  color: var(--el-color-danger);
}
.rule-body {
  padding: 12px;
}
.rule-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  & + .rule-line {
    margin-top: 10px;
  }
}
.rule-line-label {
  flex-shrink: 0;
  font-size: 13px;
  line-height: 26px;
  color: var(--el-text-color-regular);
}
.rule-line-number {
  width: 104px;
}
.rule-date-picker,
.rule-cron-input {
  flex: 1;
  min-width: 0;
}
.rule-hint {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
.cron-builder.is-disabled {
  opacity: 0.55;
  pointer-events: none;
}
.cron-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}
.cron-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 6px 2px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
  cursor: pointer;
  &:hover,
  &.is-active {
    border-color: var(--el-color-primary);
  }
  &.is-active {
    background: var(--el-color-primary-light-9);
  }
}
.cron-cell-value {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: monospace;
  font-size: 13px;
  color: var(--el-text-color-primary);
}
.cron-cell.is-any .cron-cell-value {
  color: var(--el-text-color-secondary);
}
.cron-cell-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.cycle-weekdays {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cycle-weekday {
  min-width: 38px;
  padding: 2px 8px;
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
.rule-suffix {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.rule-time {
  display: flex;
  align-items: center;
  gap: 4px;
}
.rule-time-unit {
  width: 58px;
}
.rule-time-sep {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.rule-preview {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
}
.rule-preview-label {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 20px;
}
.rule-preview-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.rule-preview-chip {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--el-bg-color);
  font-size: 12px;
  color: var(--el-text-color-regular);
  line-height: 18px;
}
.rule-preview-empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 20px;
}
/* 移动端：Cron 字段网格由 7 列改为 4 列，避免单元格过窄 */
@media (max-width: 768px) {
  .cron-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>

<style lang="scss">
.schedule-rule-popover.el-popover {
  padding: 12px;
}
/* 移动端：规则弹层宽度收窄到视口内，避免超出屏幕无法操作 */
@media (max-width: 768px) {
  .schedule-rule-popover.el-popover {
    width: calc(100vw - 24px) !important;
    max-width: calc(100vw - 24px);
  }
}

/* 公开页暗色：规则弹层内的分段选择器使用实色主色底，保证选中项白字对比度 */
body.public-chat-theme-dark .rule-panel .el-segmented {
  --el-segmented-item-selected-bg-color: var(--ac-primary-solid);
  --el-segmented-item-selected-color: var(--ac-on-primary);
}
</style>
