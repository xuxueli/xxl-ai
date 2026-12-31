<script setup lang="ts">
/*
 * Bot 任务卡：固定在会话区 Dock，展示任务状态 / 进度 / 当前步骤与可展开的步骤时间线。
 * @author xuxueli 2026-12-13
 */
import { computed, ref } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { DeskTooltip } from '@modules/common/renderer/components'
import { useProjectStore } from '@modules/plugin/project/renderer'
import type { BotTaskStatus, BotTaskStepStatus } from '../../shared'
import { useBotStore } from '../store'

const props = defineProps<{
  taskId: number
}>()
const emit = defineEmits<{ open: [sessionId: number] }>()

const store = useBotStore()
const projectStore = useProjectStore()

/* 卡片展开状态与步骤验收摘要展开状态 */
const expanded = ref(false)
const expandedSteps = ref<Set<number>>(new Set())

const task = computed(() => store.tasks.find((item) => item.id === props.taskId) ?? null)
const title = computed(() => task.value?.title ?? '')
const status = computed<BotTaskStatus>(() => task.value?.status ?? 'pending')
const statusLabel = computed(() => t(`bot.task.status.${status.value}`))
const isActive = computed(() => status.value === 'pending' || status.value === 'running')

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
const currentRow = computed(
  () => rows.value.find((row) => row.state?.status !== 'success') ?? null
)
/* 全部步骤已完成但结果汇总正文尚未落库：卡片显示汇总中，避免提前闪烁 */
const isFinishing = computed(
  () => isActive.value && total.value > 0 && currentRow.value === null
)
const failedRow = computed(
  () => rows.value.find((row) => row.state?.status === 'failed') ?? null
)
const terminalText = computed(() => {
  if (status.value === 'failed') {
    return failedRow.value?.step.title ?? task.value?.progressSummary ?? ''
  }
  return t('bot.task.progressDone', [successCount.value, total.value])
})

/* 项目名按 id 实时取，不落库 */
function projectName(id: number): string {
  return projectStore.projects.find((item) => item.id === id)?.name ?? `#${id}`
}

function stepStatus(status: BotTaskStepStatus | undefined): string {
  return t(`bot.task.stepStatus.${status ?? 'pending'}`)
}

function toggleStepSummary(no: number): void {
  const next = new Set(expandedSteps.value)
  if (next.has(no)) {
    next.delete(no)
  } else {
    next.add(no)
  }
  expandedSteps.value = next
}
</script>

<template>
  <div class="task-card" :class="status">
    <button
      type="button"
      class="card-main"
      :aria-expanded="expanded"
      :aria-label="expanded ? t('bot.taskCard.collapse') : t('bot.taskCard.expand')"
      @click="expanded = !expanded"
    >
      <span class="status-orb" :class="status">
        <el-icon v-if="status === 'completed'"><CircleCheckFilled /></el-icon>
        <el-icon v-else-if="status === 'failed' || status === 'cancelled'">
          <CircleCloseFilled />
        </el-icon>
        <el-icon v-else class="spin"><Loading /></el-icon>
      </span>

      <span class="card-text">
        <span class="title-row">
          <span class="card-title">{{ title || t('bot.event.task', [taskId]) }}</span>
          <span class="status-pill" :class="status">{{ statusLabel }}</span>
        </span>
        <span class="sub-row">
          <span>{{ t('bot.event.task', [taskId]) }}</span>
          <i class="sub-dot" />
          <span>{{ t('bot.task.progressDone', [successCount, total]) }}</span>
          <span v-if="total > 0" class="sub-percent">{{ percent }}%</span>
        </span>
      </span>

      <span class="expand-icon" :class="{ open: expanded }">
        <el-icon><ArrowDown /></el-icon>
      </span>
    </button>

    <div class="card-progress" :class="status">
      <div v-if="total === 0" class="progress-shimmer" />
      <div v-else class="progress-fill" :style="{ width: `${percent}%` }" />
    </div>

    <div v-if="isActive || terminalText" class="card-current">
      <template v-if="isActive && (total === 0 || isFinishing)">
        <span class="current-label">
          {{ isFinishing ? t('bot.taskCard.summarizing') : t('bot.taskCard.planning') }}
        </span>
        <span class="typing-dots"><i /><i /><i /></span>
      </template>
      <template v-else-if="isActive && currentRow">
        <span class="current-label">{{ t('bot.taskCard.currentStep') }}</span>
        <span class="current-index">{{ currentRow.step.no }}/{{ total }}</span>
        <span class="current-title">{{ currentRow.step.title }}</span>
        <span class="current-project">{{ projectName(currentRow.step.projectId) }}</span>
        <DeskTooltip
          v-if="currentRow.state?.sessionId"
          :content="t('bot.taskCard.open')"
          placement="top"
        >
          <button
            type="button"
            class="current-open"
            :aria-label="t('bot.taskCard.open')"
            @click.stop="emit('open', currentRow.state.sessionId)"
          >
            <el-icon><TopRight /></el-icon>
          </button>
        </DeskTooltip>
      </template>
      <template v-else>
        <span class="current-label" :class="status">{{ statusLabel }}</span>
        <span class="current-title">{{ terminalText }}</span>
      </template>
    </div>

    <div class="card-detail" :class="{ open: expanded }">
      <div class="detail-inner">
        <div class="detail-body">
          <div v-if="rows.length === 0" class="card-empty">
            {{ isActive ? t('bot.taskCard.planning') : t('bot.task.notPlanned') }}
          </div>
          <ul v-else class="step-list">
            <li
              v-for="row in rows"
              :key="row.step.no"
              class="step-item"
              :class="row.state?.status ?? 'pending'"
            >
              <div class="step-rail">
                <span class="step-node" :class="row.state?.status ?? 'pending'">
                  <el-icon v-if="row.state?.status === 'success'"><CircleCheckFilled /></el-icon>
                  <el-icon v-else-if="row.state?.status === 'failed'">
                    <CircleCloseFilled />
                  </el-icon>
                  <el-icon v-else-if="row.state?.status === 'running'" class="spin">
                    <Loading />
                  </el-icon>
                  <el-icon v-else><Circle /></el-icon>
                </span>
                <span class="step-line" />
              </div>

              <div class="step-content">
                <div class="step-head">
                  <span class="step-title">
                    <span class="step-num">{{ row.step.no }}</span>
                    {{ row.step.title }}
                  </span>
                  <span class="step-state">{{ stepStatus(row.state?.status) }}</span>
                </div>
                <div class="step-meta">
                  <span class="project-chip">{{ projectName(row.step.projectId) }}</span>
                  <button
                    v-if="row.state?.progress"
                    type="button"
                    class="link-btn"
                    @click.stop="toggleStepSummary(row.step.no)"
                  >
                    {{
                      expandedSteps.has(row.step.no)
                        ? t('bot.taskCard.hideSummary')
                        : t('bot.taskCard.showSummary')
                    }}
                    <el-icon class="chev" :class="{ open: expandedSteps.has(row.step.no) }">
                      <ArrowDown />
                    </el-icon>
                  </button>
                  <button
                    v-if="row.state?.sessionId"
                    type="button"
                    class="link-btn"
                    @click.stop="emit('open', row.state.sessionId)"
                  >
                    <el-icon><TopRight /></el-icon>{{ t('bot.taskCard.open') }}
                  </button>
                </div>
                <div v-if="expandedSteps.has(row.step.no)" class="step-summary">
                  {{ row.state?.progress }}
                </div>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.task-card {
  overflow: hidden;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-lg);
  background: var(--desk-surface-elevated);
  box-shadow: var(--desk-shadow-soft);
  transition:
    border-color var(--desk-motion-fast) var(--desk-motion-ease),
    box-shadow var(--desk-motion-fast) var(--desk-motion-ease);
}

.task-card.running {
  border-color: color-mix(in srgb, var(--desk-primary) 26%, var(--desk-border));
}

.task-card.completed {
  border-color: color-mix(in srgb, var(--desk-success) 30%, var(--desk-border));
}

.task-card.failed {
  border-color: color-mix(in srgb, var(--desk-danger) 30%, var(--desk-border));
}

.card-main {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 12px 9px 14px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--desk-motion-fast) var(--desk-motion-ease);
}

.card-main:hover {
  background: color-mix(in srgb, var(--desk-text) 3%, transparent);
}

.card-main:focus-visible {
  outline: none;
  box-shadow: var(--desk-focus-ring) inset;
}

.status-orb {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 16px;
}

.status-orb.pending,
.status-orb.running {
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.status-orb.completed {
  background: color-mix(in srgb, var(--desk-success) 14%, transparent);
  color: var(--desk-success);
}

.status-orb.failed {
  background: color-mix(in srgb, var(--desk-danger) 14%, transparent);
  color: var(--desk-danger);
}

.status-orb.cancelled {
  background: color-mix(in srgb, var(--desk-text-tertiary) 14%, transparent);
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

.card-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.card-title {
  min-width: 0;
  overflow: hidden;
  color: var(--desk-text);
  font-size: var(--desk-font-base);
  font-weight: 600;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill {
  flex-shrink: 0;
  padding: 1px 8px;
  border-radius: var(--desk-radius-pill);
  font-size: var(--desk-font-xs);
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
}

.status-pill.pending,
.status-pill.running {
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.status-pill.completed {
  background: color-mix(in srgb, var(--desk-success) 14%, transparent);
  color: var(--desk-success);
}

.status-pill.failed {
  background: color-mix(in srgb, var(--desk-danger) 14%, transparent);
  color: var(--desk-danger);
}

.status-pill.cancelled {
  background: color-mix(in srgb, var(--desk-text-tertiary) 14%, transparent);
  color: var(--desk-text-tertiary);
}

.sub-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  white-space: nowrap;
}

.sub-dot {
  flex-shrink: 0;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
}

.sub-percent {
  color: var(--desk-text-secondary);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.expand-icon {
  display: inline-flex;
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  transition: transform var(--desk-motion-fast) var(--desk-motion-ease);
}

.expand-icon.open {
  transform: rotate(180deg);
}

.card-progress {
  height: 4px;
  margin: 0 14px;
  overflow: hidden;
  border-radius: var(--desk-radius-pill);
  background: color-mix(in srgb, var(--desk-text) 7%, transparent);
}

.progress-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--desk-primary);
  transition:
    width 0.45s cubic-bezier(0.22, 0.61, 0.36, 1),
    background var(--desk-motion-fast) var(--desk-motion-ease);
}

.task-card.completed .progress-fill {
  background: var(--desk-success);
}

.task-card.failed .progress-fill {
  background: var(--desk-danger);
}

.progress-shimmer {
  width: 38%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, transparent, var(--desk-primary), transparent);
  opacity: 0.55;
  animation: task-indeterminate 1.4s ease-in-out infinite;
}

@keyframes task-indeterminate {
  from {
    transform: translateX(-120%);
  }
  to {
    transform: translateX(320%);
  }
}

.card-current {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 9px 14px 11px;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
}

.current-label {
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: var(--desk-radius-xs);
  background: color-mix(in srgb, var(--desk-text) 6%, transparent);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 18px;
}

.current-label.completed {
  background: color-mix(in srgb, var(--desk-success) 14%, transparent);
  color: var(--desk-success);
}

.current-label.failed {
  background: color-mix(in srgb, var(--desk-danger) 14%, transparent);
  color: var(--desk-danger);
}

.current-index {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.current-title {
  min-width: 0;
  overflow: hidden;
  color: var(--desk-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.current-project {
  flex-shrink: 1;
  min-width: 0;
  max-width: 40%;
  overflow: hidden;
  color: var(--desk-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.current-open {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: var(--desk-radius-sm);
  background: transparent;
  color: var(--desk-text-tertiary);
  cursor: pointer;
}

.current-open:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.typing-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.typing-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--desk-primary);
  animation: task-typing 1.2s infinite ease-in-out;
}

.typing-dots i:nth-child(2) {
  animation-delay: 0.15s;
}

.typing-dots i:nth-child(3) {
  animation-delay: 0.3s;
}

@keyframes task-typing {
  0%,
  80%,
  100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  40% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

.card-detail {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.24s ease;
}

.card-detail.open {
  grid-template-rows: 1fr;
}

.detail-inner {
  overflow: hidden;
}

.detail-body {
  margin: 0 14px;
  padding: 10px 0 12px;
  border-top: 1px solid var(--desk-border-soft);
}

.card-empty {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.step-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step-item {
  display: flex;
  gap: 9px;
}

.step-rail {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  align-items: center;
  width: 16px;
}

.step-node {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-base);
}

.step-node.success {
  color: var(--desk-success);
}

.step-node.running {
  color: var(--desk-warning);
}

.step-node.failed {
  color: var(--desk-danger);
}

.step-line {
  flex: 1;
  width: 1px;
  min-height: 14px;
  margin: 4px 0 -6px;
  background: var(--desk-border);
}

.step-item:last-child .step-line {
  display: none;
}

.step-content {
  flex: 1;
  min-width: 0;
}

.step-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.step-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  color: var(--desk-text);
  font-size: var(--desk-font-sm);
  font-weight: 500;
  line-height: 1.45;
  word-break: break-word;
}

.step-num {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.step-state {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  white-space: nowrap;
}

.step-item.running .step-state {
  color: var(--desk-warning);
}

.step-item.success .step-state {
  color: var(--desk-success);
}

.step-item.failed .step-state {
  color: var(--desk-danger);
}

.step-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 4px;
}

.project-chip {
  padding: 1px 6px;
  border-radius: var(--desk-radius-xs);
  background: color-mix(in srgb, var(--desk-text) 5%, transparent);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--desk-primary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
}

.link-btn:hover {
  color: var(--desk-primary-hover);
}

.chev {
  font-size: var(--desk-font-xs);
  transition: transform var(--desk-motion-fast) var(--desk-motion-ease);
}

.chev.open {
  transform: rotate(180deg);
}

.step-summary {
  max-height: 160px;
  margin-top: 6px;
  padding: 7px 9px;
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
