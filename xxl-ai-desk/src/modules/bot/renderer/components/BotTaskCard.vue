<script setup lang="ts">
/*
 * Bot 任务卡：常驻在创建任务的回复下方，随任务表原地更新规划与步骤进度。
 * @author xuxueli 2026-12-13
 */
import { computed, ref } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { useProjectStore } from '@modules/plugin/project/renderer'
import type { BotTaskStatus, BotTaskStepStatus } from '../../shared'
import { useBotStore } from '../store'

const props = defineProps<{
  /* 关联任务 id：步骤与状态实时读任务表 */
  taskId: number
}>()
const emit = defineEmits<{ open: [sessionId: number] }>()

const store = useBotStore()
const projectStore = useProjectStore()

/* 已展开验收摘要的步骤序号 */
const expanded = ref<Set<number>>(new Set())

const task = computed(() => store.tasks.find((item) => item.id === props.taskId) ?? null)
const title = computed(() => task.value?.title ?? '')
const status = computed<BotTaskStatus>(() => task.value?.status ?? 'pending')
const statusLabel = computed(() => t(`bot.task.status.${status.value}`))
const statusType = computed(() => {
  if (status.value === 'completed') {
    return 'success'
  }
  if (status.value === 'running') {
    return 'warning'
  }
  if (status.value === 'failed') {
    return 'danger'
  }
  return 'info'
})

/* 步骤 + 进度按序号对齐 */
const rows = computed(() =>
  (task.value?.plan ?? []).map((step) => ({
    step,
    state: task.value?.progress.find((item) => item.no === step.no) ?? null
  }))
)
const successCount = computed(
  () => task.value?.progress.filter((item) => item.status === 'success').length ?? 0
)
const total = computed(() => task.value?.plan.length ?? 0)
const percent = computed(() => task.value?.progressPercent ?? 0)
const progressColor = computed(() => {
  if (status.value === 'completed') {
    return 'var(--desk-success)'
  }
  if (status.value === 'failed') {
    return 'var(--desk-danger)'
  }
  return status.value === 'running' ? 'var(--desk-warning)' : 'var(--desk-primary)'
})

/* 项目名按 id 实时取，不落库 */
function projectName(id: number): string {
  return projectStore.projects.find((item) => item.id === id)?.name ?? `#${id}`
}

function stepStatus(status: BotTaskStepStatus | undefined): string {
  return t(`bot.task.stepStatus.${status ?? 'pending'}`)
}

function toggleSummary(no: number): void {
  const next = new Set(expanded.value)
  if (next.has(no)) {
    next.delete(no)
  } else {
    next.add(no)
  }
  expanded.value = next
}
</script>

<template>
  <div class="task-card" :class="status">
    <div class="card-head">
      <div class="card-head-text">
        <div class="card-title">{{ title || t('bot.event.task', [taskId]) }}</div>
        <div class="card-sub">
          <span>{{ t('bot.event.task', [taskId]) }}</span>
          <span class="sub-sep">·</span>
          <span>{{ t('bot.task.progressDone', [successCount, total]) }}</span>
        </div>
      </div>
      <el-tag size="small" :type="statusType">{{ statusLabel }}</el-tag>
    </div>

    <div v-if="total > 0" class="card-progress">
      <el-progress
        class="progress-bar"
        :percentage="percent"
        :stroke-width="6"
        :show-text="false"
        :color="progressColor"
      />
      <span class="progress-text">{{ percent }}%</span>
    </div>

    <div v-if="rows.length === 0" class="card-empty">
      {{ status === 'pending' || status === 'running' ? t('bot.taskCard.planning') : t('bot.task.notPlanned') }}
    </div>

    <ul v-else class="steps">
      <li
        v-for="row in rows"
        :key="row.step.no"
        class="step"
        :class="row.state?.status ?? 'pending'"
      >
        <el-icon v-if="row.state?.status === 'success'" class="step-icon success">
          <CircleCheckFilled />
        </el-icon>
        <el-icon v-else-if="row.state?.status === 'running'" class="step-icon running spin">
          <Loading />
        </el-icon>
        <el-icon v-else-if="row.state?.status === 'failed'" class="step-icon failed">
          <CircleCloseFilled />
        </el-icon>
        <el-icon v-else class="step-icon pending"><Circle /></el-icon>

        <div class="step-main">
          <div class="step-title">
            <span class="step-no">{{ row.step.no }}</span>
            {{ row.step.title }}
          </div>
          <div class="step-sub">
            <span class="step-project">{{ projectName(row.step.projectId) }}</span>
            <button
              v-if="row.state?.progress"
              type="button"
              class="summary-toggle"
              @click="toggleSummary(row.step.no)"
            >
              {{ expanded.has(row.step.no) ? t('bot.taskCard.hideSummary') : t('bot.taskCard.showSummary') }}
              <el-icon class="toggle-icon" :class="{ open: expanded.has(row.step.no) }">
                <ArrowDown />
              </el-icon>
            </button>
          </div>
          <div v-if="expanded.has(row.step.no)" class="summary-text">{{ row.state?.progress }}</div>
        </div>

        <div class="step-side">
          <span class="step-status">{{ stepStatus(row.state?.status) }}</span>
          <el-tooltip v-if="row.state?.sessionId" :content="t('bot.taskCard.open')">
            <el-button
              link
              class="step-open"
              @click="emit('open', row.state.sessionId)"
            >
              <el-icon><TopRight /></el-icon>
            </el-button>
          </el-tooltip>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped lang="scss">
.task-card {
  padding: 14px 16px;
  border: 1px solid var(--desk-border);
  border-left: 3px solid var(--desk-primary);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.task-card.completed {
  border-left-color: var(--desk-success);
}

.task-card.failed {
  border-left-color: var(--desk-danger);
}

.task-card.cancelled {
  border-left-color: var(--desk-border);
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.card-head-text {
  min-width: 0;
}

.card-title {
  font-size: var(--desk-font-base);
  font-weight: 600;
  line-height: 1.5;
  word-break: break-word;
}

.card-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.sub-sep {
  opacity: 0.6;
}

.card-progress {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}

.progress-bar {
  flex: 1;
  min-width: 0;
}

.progress-text {
  flex-shrink: 0;
  font-size: var(--desk-font-xs);
  font-weight: 600;
  color: var(--desk-text-secondary);
  font-variant-numeric: tabular-nums;
}

.card-empty {
  margin-top: 12px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.steps {
  display: flex;
  flex-direction: column;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.step {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding-bottom: 14px;
}

.step:last-child {
  padding-bottom: 0;
}

/* 步骤时间线：连接相邻步骤的状态点 */
.step:not(:last-child)::before {
  content: '';
  position: absolute;
  top: 18px;
  bottom: 0;
  left: 6px;
  width: 2px;
  border-radius: 1px;
  background: var(--desk-border);
}

.step-icon {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  margin-top: 2px;
  font-size: var(--desk-icon-md);
  background: var(--desk-surface-panel);
}

.step-icon.success {
  color: var(--desk-success);
}

.step-icon.running {
  color: var(--desk-warning);
}

.step-icon.failed {
  color: var(--desk-danger);
}

.step-icon.pending {
  color: var(--desk-text-tertiary);
}

.spin {
  animation: task-spin 1s linear infinite;
}

@keyframes task-spin {
  to {
    transform: rotate(360deg);
  }
}

.step-main {
  flex: 1;
  min-width: 0;
}

.step-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: var(--desk-font-sm);
  line-height: 1.6;
  color: var(--desk-text);
  word-break: break-word;
}

.step-no {
  flex-shrink: 0;
  font-size: var(--desk-font-xs);
  font-weight: 600;
  color: var(--desk-text-tertiary);
  font-variant-numeric: tabular-nums;
}

.step-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 2px;
}

.step-project {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.step-side {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  margin-top: 1px;
}

.step-status {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.step.running .step-status {
  color: var(--desk-warning);
}

.step.success .step-status {
  color: var(--desk-success);
}

.step.failed .step-status {
  color: var(--desk-danger);
}

.step-open {
  height: 18px;
  padding: 0;
  color: var(--desk-text-tertiary);
}

.step-open:hover {
  color: var(--desk-primary);
}

.summary-toggle {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--desk-primary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
}

.toggle-icon {
  font-size: var(--desk-font-xs);
  transition: transform var(--desk-motion-fast) ease;
}

.toggle-icon.open {
  transform: rotate(180deg);
}

.summary-text {
  max-height: 200px;
  margin-top: 8px;
  padding: 8px 10px;
  overflow: auto;
  border-radius: var(--desk-radius-sm);
  background: var(--desk-surface-content);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
