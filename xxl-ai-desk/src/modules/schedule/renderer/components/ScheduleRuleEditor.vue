/*
 * 定时任务触发规则：只读表达式 + 点击展开配置面板 + 未来触发预览。
 *   - 规则以 7 段表达式在父子组件间传递，解析与计算统一走 shared/rule；
 *   - 面板内日期选择器使用 teleported=false 就地渲染，避免嵌套浮层点击外部关闭冲突。
 * @author xuxueli 2026-11-15
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import {
  SCHEDULE_DEFAULT_RULE,
  createScheduleField,
  formatScheduleExpression,
  isValidScheduleExpression,
  nextRunTimes,
  normalizeScheduleExpression,
  parseScheduleExpression,
  singleScheduleValue,
  type ScheduleField,
  type ScheduleFieldKey,
  type ScheduleRule
} from '@modules/schedule/shared'
import { formatDateTimeSeconds } from '@modules/common/renderer/utils/format'
import { describeScheduleExpression } from '@modules/schedule/renderer/utils/ruleText'
import {
  scheduleIntervalUnitOf,
  scheduleModeOf,
  scheduleTimeOf,
  type ScheduleMode,
  type ScheduleTime
} from '@modules/schedule/renderer/utils/ruleShape'
import ScheduleRuleField from './ScheduleRuleField.vue'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()

/* 触发模式：单次 / 间隔 / 循环 / Cron */
const MODES: ScheduleMode[] = ['once', 'interval', 'cycle', 'cron']

/* 循环子模式：每天 / 每周 / 每月 */
type CycleType = 'daily' | 'weekly' | 'monthly'
const CYCLE_TYPES: CycleType[] = ['daily', 'weekly', 'monthly']

/* Cron 字段展示顺序：与表达式一致（秒 分 时 日 月 周 年） */
const CRON_FIELD_ORDER: ScheduleFieldKey[] = [
  'second',
  'minute',
  'hour',
  'day',
  'month',
  'weekday',
  'year'
]

/* 默认时间：切换模式且当前没有固定时刻时使用 */
const DEFAULT_TIME: ScheduleTime = { hour: 9, minute: 0, second: 0 }

/* 面板展开状态 */
const opened = ref(false)

/* 记录最后一次由本组件产出的表达式，用于区分外部重置与自身编辑 */
let lastEmitted = props.modelValue

/* 当前规则是否合法 */
const invalid = computed(() => !isValidScheduleExpression(props.modelValue))

/* 输出表达式并记录，避免外部监听误判为重置 */
function emitExpression(expression: string): void {
  lastEmitted = expression
  emit('update:modelValue', expression)
}

/* 规则对象：读取走解析，写入统一格式化为表达式 */
const rule = computed<ScheduleRule>({
  get: () => parseScheduleExpression(props.modelValue) ?? SCHEDULE_DEFAULT_RULE,
  set: (value) => emitExpression(formatScheduleExpression(value))
})

/* 字段位构造助手 */
function anyField(key: ScheduleFieldKey): ScheduleField {
  return createScheduleField(key, 'any')
}
function valuesField(key: ScheduleFieldKey, values: number[]): ScheduleField {
  return { ...createScheduleField(key, 'values'), values }
}
function stepField(key: ScheduleFieldKey, from: number, step: number): ScheduleField {
  return { ...createScheduleField(key, 'step'), from, step }
}

/* 写入固定时刻（保留其它日期位） */
function withTime(current: ScheduleRule, time: ScheduleTime): ScheduleRule {
  return {
    ...current,
    hour: valuesField('hour', [time.hour]),
    minute: valuesField('minute', [time.minute]),
    second: valuesField('second', [time.second])
  }
}

/* 两位补零 */
function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/* 当前视图：切到 Cron 只改变视图，保留并展示当前表达式 */
const view = ref<ScheduleMode>(scheduleModeOf(rule.value))

/* 外部换任务时重新识别模式 */
watch(
  () => props.modelValue,
  (value) => {
    if (value === lastEmitted) {
      return
    }
    lastEmitted = value
    view.value = scheduleModeOf(rule.value)
  }
)

/* 模式选项 */
const modeOptions = computed(() =>
  MODES.map((value) => ({
    value,
    label: t(`schedule.rule.triggerMode.${value}`)
  }))
)

/* 单次默认日期：今天该时刻已过则取明天 */
function defaultOnceDate(time: ScheduleTime): [number, number, number] {
  const now = new Date()
  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    time.hour,
    time.minute,
    time.second
  )
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 1)
  }
  return [candidate.getFullYear(), candidate.getMonth() + 1, candidate.getDate()]
}

/* 切换模式：间隔重置为每 30 分钟，单次取最近未来时刻，循环默认每天，Cron 保留当前表达式 */
function applyMode(next: ScheduleMode): void {
  view.value = next
  if (next === 'cron') {
    return
  }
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
    rule.value = withTime(
      {
        ...current,
        year: anyField('year'),
        month: anyField('month'),
        day: anyField('day'),
        weekday: anyField('weekday')
      },
      time
    )
    return
  }
  const [year, month, day] = defaultOnceDate(time)
  rule.value = withTime(
    {
      ...current,
      year: valuesField('year', [year]),
      month: valuesField('month', [month]),
      day: valuesField('day', [day]),
      weekday: anyField('weekday')
    },
    time
  )
}

/* 模式选段：由模式判定驱动，切换时写入对应规则 */
const mode = computed({
  get: () => view.value,
  set: (value: ScheduleMode) => applyMode(value)
})

/* 规则摘要与未来 5 次触发时间 */
const summary = computed(() => describeScheduleExpression(props.modelValue))
const previewRuns = computed(() => nextRunTimes(props.modelValue, 5))

/* 固定时刻：时分秒三段编辑 */
const timeParts = computed(() => scheduleTimeOf(rule.value) ?? DEFAULT_TIME)

function setTimePart(part: 'hour' | 'minute' | 'second', value: number | undefined): void {
  rule.value = withTime(rule.value, { ...timeParts.value, [part]: value ?? 0 })
}

/* 循环子模式：按当前星期 / 日期位识别 */
const cycleType = computed<CycleType>({
  get: () => {
    if (rule.value.weekday.mode !== 'any') {
      return 'weekly'
    }
    return rule.value.day.mode !== 'any' ? 'monthly' : 'daily'
  },
  set: (value: CycleType) => applyCycleType(value)
})

/* 循环子模式选项 */
const cycleTypeOptions = computed(() =>
  CYCLE_TYPES.map((value) => ({
    value,
    label: t(`schedule.rule.cycle.${value}`)
  }))
)

/* 切换循环子模式：保留当前时刻，按每天 / 每周 / 每月重置日期位 */
function applyCycleType(next: CycleType): void {
  const current = rule.value
  const time = scheduleTimeOf(current) ?? DEFAULT_TIME
  if (next === 'daily') {
    rule.value = withTime(
      {
        ...current,
        year: anyField('year'),
        month: anyField('month'),
        day: anyField('day'),
        weekday: anyField('weekday')
      },
      time
    )
    return
  }
  if (next === 'weekly') {
    const weekday = singleScheduleValue(current.weekday) ?? 1
    rule.value = withTime(
      {
        ...current,
        year: anyField('year'),
        month: anyField('month'),
        day: anyField('day'),
        weekday: valuesField('weekday', [weekday])
      },
      time
    )
    return
  }
  const day = singleScheduleValue(current.day)
  rule.value = withTime(
    {
      ...current,
      year: anyField('year'),
      month: anyField('month'),
      day: valuesField('day', [day && day > 0 ? day : 1]),
      weekday: anyField('weekday')
    },
    time
  )
}

/* 循环 · 每周：单选星期 */
const cycleWeekday = computed(() => singleScheduleValue(rule.value.weekday) ?? 1)

function selectCycleWeekday(value: number): void {
  rule.value = { ...rule.value, weekday: valuesField('weekday', [value]) }
}

/* 循环 · 每月：1 ~ 31 号 */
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

/* 单次日期：YYYY-MM-DD 与 7 段表达式年月日互转 */
const onceDate = computed({
  get: () => {
    const year = singleScheduleValue(rule.value.year)
    const month = singleScheduleValue(rule.value.month)
    const day = singleScheduleValue(rule.value.day)
    if (year === null || month === null || day === null || day === 0) {
      return ''
    }
    return `${year}-${pad(month)}-${pad(day)}`
  },
  set: (value: string | null) => {
    const matched = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null
    if (!matched) {
      return
    }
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

/* 单次日期不提供过去日期，避免保存后没有未来触发 */
function isPastDate(date: Date): boolean {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return date.getTime() < today.getTime()
}

/* Cron 表达式输入：直接双向写入，非法中间态交由校验与预览提示 */
const cronText = computed({
  get: () => props.modelValue,
  set: (value: string) => emitExpression(value)
})

/* 失焦时归一化合法表达式，统一空格与字段写法 */
function normalizeCronText(): void {
  const expression = normalizeScheduleExpression(props.modelValue)
  if (expression && expression !== props.modelValue) {
    emitExpression(expression)
  }
}

/* 间隔单位与数值 */
const intervalUnit = computed(() => scheduleIntervalUnitOf(rule.value))
const intervalValue = computed(() =>
  intervalUnit.value === 'hour' ? rule.value.hour.step : rule.value.minute.step
)
const intervalUnitOptions = computed(() => [
  { label: t('schedule.rule.unit.minute'), value: 'minute' },
  { label: t('schedule.rule.unit.hour'), value: 'hour' }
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

/* 当前选中的 Cron 字段位 */
const activeField = ref<ScheduleFieldKey>('second')

/* Cron 各字段位的表达式片段，用于格子展示 */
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

/* 更新单个 Cron 字段位 */
function updateField(key: ScheduleFieldKey, field: ScheduleField): void {
  rule.value = { ...rule.value, [key]: field }
}
</script>

<template>
  <el-popover
    v-model:visible="opened"
    trigger="click"
    placement="bottom-start"
    :width="420"
    :show-arrow="false"
    popper-class="schedule-rule-popover"
  >
    <template #reference>
      <div class="rule-trigger" :class="{ 'is-open': opened }" :title="t('schedule.rule.triggerTip')">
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

      <div v-if="invalid" class="rule-invalid">{{ t('schedule.rule.invalid') }}</div>

      <div class="rule-body">
        <div v-if="view === 'interval'" class="rule-line">
          <span class="rule-line-label">{{ t('schedule.rule.intervalEvery') }}</span>
          <el-input-number
            v-model="intervalValueModel"
            :min="1"
            :max="intervalUnit === 'hour' ? 23 : 59"
            controls-position="right"
            class="rule-line-number"
          />
          <el-segmented
            :model-value="intervalUnit"
            :options="intervalUnitOptions"
            size="small"
            @update:model-value="(unit: 'minute' | 'hour') => applyInterval(unit, intervalValue)"
          />
        </div>

        <template v-else-if="view === 'once'">
          <div class="rule-line">
            <span class="rule-line-label">{{ t('schedule.rule.date') }}</span>
            <el-date-picker
              v-model="onceDate"
              type="date"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
              :clearable="false"
              :teleported="false"
              :disabled-date="isPastDate"
              class="rule-date-picker"
            />
          </div>
        </template>

        <template v-else-if="view === 'cycle'">
          <div class="rule-line">
            <span class="rule-line-label">{{ t('schedule.rule.cycle.type') }}</span>
            <el-segmented v-model="cycleType" :options="cycleTypeOptions" size="small" />
          </div>
          <div v-if="cycleType === 'weekly'" class="rule-line">
            <span class="rule-line-label">{{ t('schedule.rule.weekdays') }}</span>
            <div class="cycle-weekdays">
              <button
                v-for="value in 7"
                :key="value"
                type="button"
                class="cycle-weekday"
                :class="{ 'is-active': cycleWeekday === value }"
                @click="selectCycleWeekday(value)"
              >
                {{ t('schedule.rule.weekLabel', [t(`schedule.rule.weekday.${value}`)]) }}
              </button>
            </div>
          </div>
          <div v-if="cycleType === 'monthly'" class="rule-line">
            <span class="rule-line-label">{{ t('schedule.rule.monthDays') }}</span>
            <el-input-number
              v-model="cycleDay"
              :min="1"
              :max="31"
              :controls="false"
              class="rule-time-unit cycle-day"
            />
            <span class="rule-suffix">{{ t('schedule.rule.dayUnit') }}</span>
          </div>
        </template>

        <template v-else>
          <div class="rule-line">
            <span class="rule-line-label">{{ t('schedule.rule.cronExpression') }}</span>
            <el-input
              v-model="cronText"
              class="rule-cron-input"
              :placeholder="t('schedule.rule.cronPlaceholder')"
              @blur="normalizeCronText"
            />
          </div>
          <div class="rule-hint">{{ t('schedule.rule.cronTip') }}</div>
          <div class="cron-builder" :class="{ 'is-disabled': invalid }">
            <div class="cron-grid">
              <button
                v-for="key in CRON_FIELD_ORDER"
                :key="key"
                type="button"
                class="cron-cell"
                :class="{ 'is-active': activeField === key, 'is-any': cronTokens[key] === '*' }"
                :title="cronTokens[key]"
                :disabled="invalid"
                @click="activeField = key"
              >
                <span class="cron-cell-value">{{ cronTokens[key] }}</span>
                <span class="cron-cell-label">{{ t(`schedule.rule.fields.${key}`) }}</span>
              </button>
            </div>
            <ScheduleRuleField
              :key="activeField"
              :field-key="activeField"
              :model-value="rule[activeField]"
              @update:model-value="(field: ScheduleField) => updateField(activeField, field)"
            />
          </div>
        </template>

        <div v-if="view === 'once' || view === 'cycle'" class="rule-line">
          <span class="rule-line-label">{{ t('schedule.rule.time') }}</span>
          <div class="rule-time">
            <el-input-number
              :model-value="timeParts.hour"
              :min="0"
              :max="23"
              :controls="false"
              class="rule-time-unit"
              @update:model-value="(value: number | undefined) => setTimePart('hour', value)"
            />
            <span class="rule-time-sep">:</span>
            <el-input-number
              :model-value="timeParts.minute"
              :min="0"
              :max="59"
              :controls="false"
              class="rule-time-unit"
              @update:model-value="(value: number | undefined) => setTimePart('minute', value)"
            />
            <span class="rule-time-sep">:</span>
            <el-input-number
              :model-value="timeParts.second"
              :min="0"
              :max="59"
              :controls="false"
              class="rule-time-unit"
              @update:model-value="(value: number | undefined) => setTimePart('second', value)"
            />
          </div>
        </div>
      </div>

      <div class="rule-preview">
        <span class="rule-preview-label">{{ t('schedule.rule.nextRuns') }}</span>
        <div v-if="previewRuns.length === 0" class="rule-preview-empty">
          {{ t('schedule.rule.previewEmpty') }}
        </div>
        <div v-else class="rule-preview-list">
          <span v-for="item in previewRuns" :key="item" class="rule-preview-chip">
            {{ formatDateTimeSeconds(item) }}
          </span>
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
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-content);
  cursor: pointer;
  transition: border-color var(--desk-motion-fast) var(--desk-motion-ease);
}

.rule-trigger:hover,
.rule-trigger.is-open {
  border-color: var(--desk-primary);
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
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-sm);
  line-height: 18px;
  color: var(--desk-text);
}

.rule-trigger-summary {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--desk-font-xs);
  line-height: 16px;
  color: var(--desk-text-tertiary);
}

.rule-trigger-icon {
  flex-shrink: 0;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  transition: transform var(--desk-motion-fast) var(--desk-motion-ease);
}

.rule-trigger.is-open .rule-trigger-icon {
  transform: rotate(180deg);
}

.rule-panel {
  margin: -12px;
}

.rule-head {
  padding: 12px 12px 0;
}

.rule-invalid {
  padding: 8px 12px 0;
  font-size: var(--desk-font-sm);
  color: var(--desk-danger);
}

.rule-body {
  padding: 12px;
}

.rule-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.rule-line + .rule-line {
  margin-top: 10px;
}

.rule-line-label {
  flex-shrink: 0;
  font-size: var(--desk-font-sm);
  line-height: 26px;
  color: var(--desk-text-secondary);
}

.rule-line-number {
  width: 104px;
}

.rule-date-picker,
.rule-cron-input {
  flex: 1;
  min-width: 0;
}

.rule-cron-input :deep(.el-input__inner) {
  font-family: var(--desk-font-mono);
}

.cron-builder.is-disabled {
  opacity: 0.55;
  pointer-events: none;
}

.rule-hint {
  margin-top: 8px;
  font-size: var(--desk-font-xs);
  line-height: 1.5;
  color: var(--desk-text-tertiary);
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
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-content);
  font-family: inherit;
  cursor: pointer;
  transition: border-color var(--desk-motion-fast) var(--desk-motion-ease);
}

.cron-cell:hover {
  border-color: var(--desk-primary);
}

.cron-cell:focus-visible {
  outline: 2px solid var(--desk-primary);
  outline-offset: -2px;
}

.cron-cell.is-active {
  border-color: var(--desk-primary);
  background: var(--desk-primary-soft);
}

.cron-cell-value {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-sm);
  line-height: 18px;
  color: var(--desk-text);
}

.cron-cell.is-any .cron-cell-value {
  color: var(--desk-text-tertiary);
}

.cron-cell.is-active .cron-cell-value {
  color: var(--desk-primary);
}

.cron-cell-label {
  font-size: var(--desk-font-xs);
  line-height: 16px;
  color: var(--desk-text-tertiary);
}

.cron-grid + .rule-field-panel {
  margin-top: 8px;
}

.cycle-weekdays {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cycle-weekday {
  min-width: 38px;
  padding: 2px 8px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-pill);
  background: transparent;
  font-family: inherit;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
  line-height: 22px;
  cursor: pointer;
}

.cycle-weekday:hover {
  border-color: var(--desk-primary);
  color: var(--desk-primary);
}

.cycle-weekday.is-active {
  border-color: var(--desk-primary);
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.rule-suffix {
  font-size: var(--desk-font-sm);
  color: var(--desk-text-tertiary);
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
  font-size: var(--desk-font-sm);
  color: var(--desk-text-tertiary);
}

.rule-preview {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-top: 1px solid var(--desk-border);
  background: var(--desk-surface-panel);
}

.rule-preview-label {
  flex-shrink: 0;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  line-height: 20px;
}

.rule-preview-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.rule-preview-chip {
  padding: 1px 8px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-surface-content);
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
  line-height: 18px;
}

.rule-preview-empty {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  line-height: 20px;
}
</style>

<style lang="scss">
/* 浮层内容由本组件排版，覆盖 el-popover 默认内边距 */
.schedule-rule-popover.el-popover {
  padding: 12px;
}
</style>
