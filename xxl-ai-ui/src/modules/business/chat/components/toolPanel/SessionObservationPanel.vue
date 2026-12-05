<!--
  会话观测：只读展示当前会话的统计、Token 用量与上下文已用。
  面板激活时轮询刷新，切走 / 关闭即停止。
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@/i18n'
import { chatApi } from '../../api'
import type { Session } from '@/modules/business/session/types'

const props = defineProps<{
  /** 当前会话主键；新建会话未创建时为空 */
  sessionId?: number
  /** 观测 Tab 是否处于打开状态 */
  active?: boolean
}>()

/** 轮询间隔：与文件 Tab 保持一致 */
const POLL_INTERVAL_MILLIS = 3000

const detail = ref<Session>()
const loading = ref(false)
const error = ref('')
let pollTimer: number | undefined
let polling = false

/** 数值格式化：千分位 */
function formatCount(value?: number): string {
  return Number(value ?? 0).toLocaleString()
}

/** Token 展示：K / M 缩写 */
function formatToken(value?: number): string {
  const count = Math.max(0, Number(value ?? 0))
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return String(count)
}

/** 估算 token 展示：带 ~ 前缀 */
function formatApproxToken(value?: number): string {
  return `~${formatToken(value)}`
}

/** 耗时格式化 */
function formatDuration(value?: number): string {
  const ms = Math.max(0, Number(value ?? 0))
  if (ms < 1000) return `${Math.round(ms)}ms`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return t('business.chat.turnDurationSec', [seconds])
  return t('business.chat.turnDurationMinSec', [Math.floor(seconds / 60), seconds % 60])
}

/** 输出速度（TPS）：输出 Token / 模型耗时秒数 */
const tps = computed(() => {
  const metrics = detail.value?.metrics
  return metrics && metrics.modelMs > 0
    ? Math.round(metrics.outputTokens / (metrics.modelMs / 1000))
    : 0
})

/** 缓存命中率：缓存读取 / 全部输入 */
const cacheHit = computed<number | null>(() => {
  const metrics = detail.value?.metrics
  if (!metrics) return null
  const prompt = metrics.inputTokens + metrics.cacheReadTokens + metrics.cacheWriteTokens
  return prompt > 0 ? Math.round((metrics.cacheReadTokens / prompt) * 100) : null
})

/** 统计行 */
const statsRows = computed(() => {
  const metrics = detail.value?.metrics
  return [
    { key: 'turns', label: t('business.chat.observation.turns'), value: formatCount(metrics?.turns) },
    { key: 'steps', label: t('business.chat.observation.steps'), value: formatCount(metrics?.steps) },
    { key: 'modelTime', label: t('business.chat.observation.modelTime'), value: formatDuration(metrics?.modelMs) },
    { key: 'toolTime', label: t('business.chat.observation.toolTime'), value: formatDuration(metrics?.toolMs) },
    {
      key: 'tps',
      label: t('business.chat.observation.tps'),
      value: tps.value > 0 ? t('business.chat.observation.tpsValue', [tps.value]) : '—'
    }
  ]
})

/** Token 用量行 */
const tokenRows = computed(() => {
  const metrics = detail.value?.metrics
  const unit = t('business.chat.observation.tokenUnit')
  return [
    { key: 'total', label: t('business.chat.observation.totalTokens'), value: `${formatToken(metrics?.totalTokens)} ${unit}` },
    { key: 'input', label: t('business.chat.observation.inputTokens'), value: `${formatToken(metrics?.inputTokens)} ${unit}` },
    { key: 'cacheRead', label: t('business.chat.observation.cacheReadTokens'), value: `${formatToken(metrics?.cacheReadTokens)} ${unit}` },
    { key: 'output', label: t('business.chat.observation.outputTokens'), value: `${formatToken(metrics?.outputTokens)} ${unit}` },
    { key: 'cacheHit', label: t('business.chat.observation.cacheHit'), value: cacheHit.value === null ? '—' : `${cacheHit.value}%` }
  ]
})

/** 上下文已用 */
const contextRows = computed(() => {
  const context = detail.value?.context
  const breakdown = context?.breakdown
  return [
    { key: 'used', label: t('business.chat.observation.contextUsed'), value: formatApproxToken(context?.used) },
    {
      key: 'window',
      label: t('business.chat.observation.contextWindow'),
      value: context?.window ? formatToken(context.window) : '—'
    },
    {
      key: 'system',
      label: t('business.chat.observation.systemTokens'),
      value: breakdown ? formatApproxToken(breakdown.systemTokens) : '—'
    },
    {
      key: 'tools',
      label: t('business.chat.observation.toolTokens'),
      value: breakdown ? formatApproxToken(breakdown.toolTokens) : '—'
    },
    {
      key: 'messages',
      label: t('business.chat.observation.messageTokens'),
      value: breakdown ? formatApproxToken(breakdown.messageTokens) : '—'
    }
  ]
})

/** 上下文占用百分比：窗口未知返回 null */
const contextPercent = computed<number | null>(() => {
  const context = detail.value?.context
  if (!context?.window) return null
  return Math.min(100, Math.max(0, (context.used / context.window) * 100))
})

/** 占用分级：90% 以上危险，70% 以上警告 */
const contextTone = computed(() => {
  const percent = contextPercent.value
  if (percent === null) return 'normal'
  if (percent >= 90) return 'danger'
  return percent >= 70 ? 'warning' : 'normal'
})

/** 拉取会话详情：保留旧数据，避免轮询闪烁 */
async function loadDetail(): Promise<void> {
  const sessionId = props.sessionId
  if (!sessionId || polling || props.active === false) return
  polling = true
  if (!detail.value) loading.value = true
  try {
    const response = await chatApi.loadSessionDetail(sessionId)
    if (props.sessionId === sessionId) {
      detail.value = response.data
      error.value = ''
    }
  } catch {
    if (props.sessionId === sessionId && !detail.value) {
      error.value = t('business.chat.observation.loadFail')
    }
  } finally {
    polling = false
    loading.value = false
  }
}

/** 启动 / 停止轮询 */
function startPolling(): void {
  stopPolling()
  if (!props.sessionId || props.active === false) return
  void loadDetail()
  pollTimer = window.setInterval(() => {
    void loadDetail()
  }, POLL_INTERVAL_MILLIS)
}

function stopPolling(): void {
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer)
    pollTimer = undefined
  }
}

/** 切换会话：清空旧数据后按当前激活态刷新 */
watch(
  () => props.sessionId,
  () => {
    detail.value = undefined
    error.value = ''
    if (props.active !== false) {
      startPolling()
    }
  }
)

/** 打开观测 Tab：立即刷新并轮询；切走 / 关闭即停止 */
watch(
  () => props.active,
  (active) => {
    if (active === false) {
      stopPolling()
    } else {
      startPolling()
    }
  },
  { immediate: true }
)

onBeforeUnmount(stopPolling)
</script>

<template>
  <div class="session-observation">
    <template v-if="sessionId">
      <div v-if="loading && !detail" class="observation-empty">
        <el-icon class="spin"><Loading /></el-icon>
      </div>
      <div v-else-if="error" class="observation-empty error">{{ error }}</div>
      <template v-else-if="detail">
        <!-- 会话统计 -->
        <section class="info-section">
          <div class="section-title">{{ t('business.chat.observation.stats') }}</div>
          <div class="field-grid">
            <div v-for="row in statsRows" :key="row.key" class="field">
              <span class="field-label">{{ row.label }}</span>
              <span class="field-value">{{ row.value }}</span>
            </div>
          </div>
        </section>

        <!-- Token 用量 -->
        <section class="info-section">
          <div class="section-title">{{ t('business.chat.observation.tokenUsage') }}</div>
          <div class="field-grid">
            <div v-for="row in tokenRows" :key="row.key" class="field">
              <span class="field-label">{{ row.label }}</span>
              <span class="field-value">{{ row.value }}</span>
            </div>
          </div>
        </section>

        <!-- 上下文已用 -->
        <section class="info-section">
          <div class="section-title">
            <span>{{ t('business.chat.observation.context') }}</span>
            <span v-if="contextPercent !== null" class="section-meta" :class="contextTone">
              {{ contextPercent.toFixed(0) }}%
            </span>
          </div>
          <div v-if="contextPercent !== null" class="context-bar">
            <div
              v-if="contextPercent > 0"
              class="context-bar-fill"
              :class="contextTone"
              :style="{ width: `${contextPercent}%` }"
            />
          </div>
          <div class="field-grid">
            <div v-for="row in contextRows" :key="row.key" class="field">
              <span class="field-label">{{ row.label }}</span>
              <span class="field-value">{{ row.value }}</span>
            </div>
          </div>
        </section>
      </template>
    </template>
    <div v-else class="observation-empty">{{ t('business.chat.observation.noSession') }}</div>
  </div>
</template>

<style scoped>
.session-observation {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 18px;
  min-height: 0;
  padding: 14px 16px 18px;
  overflow-y: auto;
  container-type: inline-size;
}

/* 分区之间用细分隔线隔离 */
.info-section + .info-section {
  padding-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}

/* 上下文百分比：贴标题右侧 */
.section-meta {
  margin-left: auto;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

.section-meta.warning {
  color: var(--el-color-warning);
}

.section-meta.danger {
  color: var(--el-color-danger);
}

/* 字段网格：按面板宽度自适应列数 */
.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 18px;
  row-gap: 12px;
}

@container (min-width: 440px) {
  .field-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container (min-width: 680px) {
  .field-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

/* 单字段：标签在上、数值在下 */
.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  line-height: 1.5;
}

.field-label {
  overflow: hidden;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.field-value {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 上下文进度条 */
.context-bar {
  height: 4px;
  margin-bottom: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--el-fill-color-light);
}

.context-bar-fill {
  height: 100%;
  border-radius: inherit;
  transition: width 0.2s ease;
}

.context-bar-fill.normal {
  background: var(--el-color-primary);
}

.context-bar-fill.warning {
  background: var(--el-color-warning);
}

.context-bar-fill.danger {
  background: var(--el-color-danger);
}

.observation-empty {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  color: var(--el-text-color-placeholder);
  font-size: 13px;
  text-align: center;
}

.observation-empty.error {
  color: var(--el-color-danger);
}

.spin {
  animation: observation-spin 1s linear infinite;
}

@keyframes observation-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
