<script setup lang="ts">
/*
 * Bot 同步事件卡：按 event_type 统一呈现分配 / 重试 / 进展 / 计划 / 结果 / 汇总。
 * @author xuxueli 2026-12-13
 */
import { computed } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { MarkdownBlock } from '@modules/common/renderer/components'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { parseBotEventValue, type BotEvent } from '../../shared'
import { useBotStore } from '../store'

const props = defineProps<{
  event: BotEvent
  /* 事件消息正文：汇总事件按 Markdown 渲染，其余按纯文本展示 */
  content: string
}>()
const emit = defineEmits<{ open: [sessionId: number] }>()

const store = useBotStore()
const projectStore = useProjectStore()

/* event_value 解析：畸形数据回退为空对象 */
const payload = computed(() => parseBotEventValue(props.event))

/* 事件类型短名，用于文案与样式（task.dispatch → dispatch） */
const kind = computed(() => props.event.eventType.split('.').pop() ?? '')
const isSummary = computed(() => kind.value === 'summary')
/* 只有终态事件展示任务状态，避免历史卡片随任务后续状态变化而改色 */
const showStatus = computed(() =>
  ['complete', 'fail', 'timeout', 'cancel'].includes(kind.value)
)

const taskId = computed(() => Number(payload.value.taskId) || 0)
const task = computed(() => store.tasks.find((item) => item.id === taskId.value) ?? null)
const stepNo = computed(() => Number(payload.value.stepNo) || 0)
const step = computed(() => task.value?.plan.find((item) => item.no === stepNo.value) ?? null)
const sessionId = computed(() => Number(payload.value.sessionId) || 0)
const attempts = computed(() => Number(payload.value.attempts) || 0)
const completed = computed(() => Number(payload.value.completed) || 0)
const total = computed(() => Number(payload.value.total) || task.value?.plan.length || 0)
const percent = computed(() => Number(payload.value.percent) || task.value?.progressPercent || 0)
/* 失败 / 超时用强调色展示原因，取消保持中性 */
const isDanger = computed(() => kind.value === 'fail' || kind.value === 'timeout')
const progressColor = computed(() =>
  percent.value >= 100 ? 'var(--desk-success)' : 'var(--desk-warning)'
)
const projectId = computed(() => Number(payload.value.projectId) || step.value?.projectId || 0)
const projectName = computed(
  () => projectStore.projects.find((item) => item.id === projectId.value)?.name ?? ''
)

const statusLabel = computed(() =>
  task.value ? t(`bot.task.status.${task.value.status}`) : ''
)
const statusType = computed(() => {
  if (task.value?.status === 'completed') {
    return 'success'
  }
  if (task.value?.status === 'running') {
    return 'warning'
  }
  if (task.value?.status === 'failed') {
    return 'danger'
  }
  return 'info'
})
</script>

<template>
  <div class="event-card" :class="kind">
    <div class="event-head">
      <div class="event-head-main">
        <span class="event-badge">{{ t(`bot.event.${kind}`) }}</span>
        <span v-if="task" class="event-task">
          {{ t('bot.event.task', [task.id]) }}
          <span class="event-task-title"> · {{ task.title }}</span>
        </span>
      </div>
      <div class="event-head-side">
        <span v-if="kind === 'progress'" class="event-ratio">{{ completed }}/{{ total }}</span>
        <el-tag v-if="showStatus && statusLabel" size="small" :type="statusType">
          {{ statusLabel }}
        </el-tag>
      </div>
    </div>

    <div v-if="isSummary" class="event-summary">
      <MarkdownBlock :content="content" />
    </div>

    <div v-else class="event-text" :class="{ danger: isDanger }">{{ content }}</div>

    <div v-if="step || projectName || attempts" class="event-meta">
      <span v-if="step" class="meta-chip">{{ t('bot.event.step', [step.no, step.title]) }}</span>
      <span v-if="projectName" class="meta-chip">{{ t('bot.event.project', [projectName]) }}</span>
      <span v-if="attempts" class="meta-chip">{{ t('bot.event.attempt', [attempts]) }}</span>
    </div>

    <div v-if="kind === 'progress'" class="event-progress-row">
      <el-progress
        class="event-progress"
        :percentage="percent"
        :stroke-width="6"
        :show-text="false"
        :color="progressColor"
      />
      <span class="event-percent">{{ percent }}%</span>
    </div>

    <div v-if="sessionId" class="event-foot">
      <el-button plain type="primary" size="small" @click="emit('open', sessionId)">
        {{ t('bot.taskCard.open') }}
      </el-button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.event-card {
  padding: 12px 14px;
  border: 1px solid var(--desk-border);
  border-left: 3px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.event-card.dispatch,
.event-card.create,
.event-card.send {
  border-left-color: var(--desk-primary);
}

.event-card.progress,
.event-card.summary {
  border-left-color: var(--desk-primary);
}

.event-card.retry,
.event-card.replan {
  border-left-color: var(--desk-warning);
}

.event-card.complete {
  border-left-color: var(--desk-success);
}

.event-card.fail,
.event-card.timeout {
  border-left-color: var(--desk-danger);
}

.event-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.event-head-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.event-badge {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-surface-content);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
  white-space: nowrap;
}

.event-badge::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.event-card.dispatch .event-badge,
.event-card.progress .event-badge,
.event-card.summary .event-badge {
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.event-card.retry .event-badge,
.event-card.replan .event-badge {
  background: color-mix(in srgb, var(--desk-warning) 12%, transparent);
  color: var(--desk-warning);
}

.event-card.complete .event-badge {
  background: color-mix(in srgb, var(--desk-success) 12%, transparent);
  color: var(--desk-success);
}

.event-card.fail .event-badge,
.event-card.timeout .event-badge {
  background: color-mix(in srgb, var(--desk-danger) 12%, transparent);
  color: var(--desk-danger);
}

.event-task {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.event-task-title {
  color: var(--desk-text-secondary);
}

.event-head-side {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
}

.event-ratio {
  font-size: var(--desk-font-xs);
  font-weight: 600;
  color: var(--desk-text);
  font-variant-numeric: tabular-nums;
}

.event-text {
  margin-top: 10px;
  font-size: var(--desk-font-base);
  font-weight: 500;
  line-height: 1.6;
  color: var(--desk-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.event-text.danger {
  color: var(--desk-danger);
}

.event-summary {
  margin-top: 10px;
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
}

.event-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.meta-chip {
  max-width: 100%;
  padding: 2px 8px;
  overflow: hidden;
  border-radius: var(--desk-radius-xs);
  background: var(--desk-surface-content);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-progress-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}

.event-progress {
  flex: 1;
  min-width: 0;
}

.event-percent {
  flex-shrink: 0;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
  font-variant-numeric: tabular-nums;
}

.event-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
</style>
