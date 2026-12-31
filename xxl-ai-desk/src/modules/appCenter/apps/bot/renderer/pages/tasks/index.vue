<script setup lang="ts">
/*
 * Bot 工作台：按状态分栏只读查看 Bot 规划的任务与步骤进展。
 * @author xuxueli 2026-12-13
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { DeskTooltip, PageHeading } from '@modules/common/renderer/components'
import { formatDateTime, formatDateTimeSeconds, formatLongDuration } from '@modules/common/renderer/utils/format'
import { buildDateRangeShortcuts } from '@modules/common/renderer/utils/dateRange'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useChatStore } from '@modules/chat/renderer'
import type { BotTaskDTO, BotTaskStatus, BotTaskStepStatus } from '../../../shared'
import { useBotStore } from '../../store'

const route = useRoute()
const router = useRouter()
const store = useBotStore()
const projectStore = useProjectStore()
const agentStore = useAgentStore()
const chatStore = useChatStore()
const searchInput = ref('')
const keyword = ref('')
const dateRange = ref<[string, string] | null>(null)
const dateRangeShortcuts = buildDateRangeShortcuts()
const selectedId = ref(0)
const detailVisible = ref(false)

const COLUMNS: Array<{ status: BotTaskStatus; color: string }> = [
  { status: 'pending', color: 'var(--desk-text-tertiary)' },
  { status: 'running', color: 'var(--desk-primary)' },
  { status: 'failed', color: 'var(--desk-danger)' },
  { status: 'completed', color: 'var(--desk-success)' },
  { status: 'cancelled', color: 'var(--desk-text-tertiary)' }
]

function taskTime(task: BotTaskDTO): string {
  return task.startedAt || task.addTime
}

function inDateRange(task: BotTaskDTO): boolean {
  if (!dateRange.value) {
    return true
  }
  const [firstDay, lastDay] = dateRange.value
  const start = new Date(`${firstDay}T00:00:00`).getTime()
  const end = new Date(`${lastDay}T00:00:00`)
  end.setDate(end.getDate() + 1)
  const at = Date.parse(taskTime(task))
  return Number.isFinite(at) && at >= start && at < end.getTime()
}

const visibleTasks = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  return store.tasks.filter((task) => {
    if (!inDateRange(task)) {
      return false
    }
    if (!text) {
      return true
    }
    return `${task.title} ${task.goal} ${task.progressSummary}`.toLowerCase().includes(text)
  })
})

const selected = computed(
  () => store.tasks.find((task) => task.id === selectedId.value) ?? null
)

function tasksOf(status: BotTaskStatus): BotTaskDTO[] {
  return visibleTasks.value
    .filter((task) => task.status === status)
    .sort((a, b) => taskTime(b).localeCompare(taskTime(a)))
}

function projectName(id: number): string {
  return projectStore.projects.find((item) => item.id === id)?.name ?? String(id)
}

function agentName(id: number): string {
  return agentStore.agents.find((item) => item.id === id)?.name ?? String(id)
}

function bindingOf(projectId: number) {
  return store.bot?.projectBindings.find((item) => item.projectId === projectId) ?? null
}

function stepState(task: BotTaskDTO, no: number) {
  return task.progress.find((item) => item.no === no) ?? null
}

function statusLabel(status: BotTaskStatus): string {
  return t(`bot.task.status.${status}`)
}

function statusType(status: BotTaskStatus): 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'completed') {
    return 'success'
  }
  if (status === 'running') {
    return 'warning'
  }
  if (status === 'failed') {
    return 'danger'
  }
  return 'info'
}

function successCount(task: BotTaskDTO): number {
  return task.progress.filter((item) => item.status === 'success').length
}

function stepStatusType(status: BotTaskStepStatus): 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'success') {
    return 'success'
  }
  if (status === 'running') {
    return 'warning'
  }
  if (status === 'failed') {
    return 'danger'
  }
  return 'info'
}

function applySearch(): void {
  keyword.value = searchInput.value.trim()
}

function resetFilters(): void {
  searchInput.value = ''
  keyword.value = ''
  dateRange.value = null
  void refresh()
}

function timeoutText(task: BotTaskDTO): string {
  return task.timeoutMinutes > 0
    ? t('bot.task.detail.timeoutValue', [task.timeoutMinutes])
    : t('bot.task.detail.unlimited')
}

function durationText(task: BotTaskDTO): string {
  if (!task.startedAt) {
    return '-'
  }
  const start = Date.parse(task.startedAt)
  const end = task.endedAt ? Date.parse(task.endedAt) : Date.now()
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return '-'
  }
  return formatLongDuration(Math.max(0, end - start))
}

function openDetail(task: BotTaskDTO): void {
  selectedId.value = task.id
  detailVisible.value = true
}

async function openSession(sessionId: number): Promise<void> {
  await chatStore.selectSession(sessionId)
  await router.push('/')
}

/* 删除任务：确认后移除记录，运行中的当前步骤由主进程终止 */
async function removeTask(task: BotTaskDTO): Promise<void> {
  try {
    await ElMessageBox.confirm(
      t('bot.task.detail.deleteConfirm', [task.title]),
      t('bot.task.detail.delete'),
      {
        type: 'warning',
        confirmButtonType: 'danger',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
  } catch {
    return
  }
  try {
    await store.removeTask(task.id)
    if (selectedId.value === task.id) {
      detailVisible.value = false
    }
    ElMessage.success(t('bot.task.detail.deleted'))
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

/* 运行中任务可终止 */
function isActiveTask(task: BotTaskDTO): boolean {
  return task.status === 'pending' || task.status === 'running'
}

/* 终止任务：写取消状态并中断当前步骤子会话 */
async function cancelTask(task: BotTaskDTO): Promise<void> {
  try {
    await ElMessageBox.confirm(
      t('bot.task.detail.cancelConfirm', [task.title]),
      t('bot.task.detail.cancel'),
      {
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
  } catch {
    return
  }
  try {
    await store.taskCommand(task.id, 'cancel')
    ElMessage.success(t('bot.task.detail.cancelDone'))
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

/* 卡片右上角菜单：终止 / 删除任务 */
function onTaskCommand(task: BotTaskDTO, command: string): void {
  if (command === 'delete') {
    void removeTask(task)
    return
  }
  if (command === 'cancel') {
    void cancelTask(task)
  }
}

async function refresh(): Promise<void> {
  try {
    await Promise.all([store.loadBot(), store.loadTasks()])
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

onMounted(async () => {
  store.bind()
  await refresh()
  /* 从 Bot 会话任务卡跳转：直接打开对应任务详情 */
  const taskId = Number(route.query.taskId) || 0
  if (taskId && store.tasks.some((task) => task.id === taskId)) {
    selectedId.value = taskId
    detailVisible.value = true
  }
})

onBeforeUnmount(() => {
  store.unbindEvents()
})
</script>

<template>
  <div class="bot-board">
    <PageHeading :title="t('bot.task.title')" :description="t('bot.task.description')" />

    <div class="toolbar">
      <el-input
        v-model="searchInput"
        class="search"
        clearable
        :placeholder="t('bot.task.searchPlaceholder')"
        @keyup.enter="applySearch"
        @clear="applySearch"
      />
      <span class="filter-label">{{ t('bot.task.timeFilter') }}</span>
      <span class="filter-dates">
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          :start-placeholder="t('bot.task.rangeStart')"
          :end-placeholder="t('bot.task.rangeEnd')"
          :shortcuts="dateRangeShortcuts"
          unlink-panels
        />
      </span>
      <el-button @click="applySearch">
        <el-icon><Search /></el-icon>
        {{ t('bot.task.search') }}
      </el-button>
      <el-button @click="resetFilters">
        <el-icon><Refresh /></el-icon>
        {{ t('bot.task.reset') }}
      </el-button>
    </div>

    <div class="board">
      <section v-for="column in COLUMNS" :key="column.status" class="column">
        <header class="column-head">
          <span class="dot" :style="{ backgroundColor: column.color }"></span>
          <span class="column-title">{{ statusLabel(column.status) }}</span>
          <span class="column-count">{{ tasksOf(column.status).length }}</span>
        </header>
        <div class="column-body">
          <div
            v-for="task in tasksOf(column.status)"
            :key="task.id"
            class="task-card"
            role="button"
            tabindex="0"
            @click="openDetail(task)"
            @keydown.enter="openDetail(task)"
          >
            <div class="card-head">
              <el-tooltip placement="top" effect="light" popper-class="desk-text-popper" :show-after="200">
                <template #content>
                  <div class="desk-text-content">{{ task.title }}</div>
                </template>
                <div class="task-title">{{ task.title }}</div>
              </el-tooltip>
              <span class="card-menu" @click.stop>
                <el-dropdown trigger="click" @command="(command: string) => onTaskCommand(task, command)">
                  <button type="button" class="card-menu-btn" :aria-label="t('common.actions')">
                    <el-icon><MoreFilled /></el-icon>
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item
                        v-if="isActiveTask(task)"
                        command="cancel"
                      >
                        <el-icon><VideoPause /></el-icon>{{ t('bot.task.detail.cancel') }}
                      </el-dropdown-item>
                      <el-dropdown-item command="delete">
                        <el-icon><Delete /></el-icon>{{ t('bot.task.detail.delete') }}
                      </el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </span>
            </div>
            <div class="progress-text">
              {{ t('bot.task.cardProgress', [successCount(task), task.plan.length, task.progressPercent]) }}
            </div>
            <el-progress
              :percentage="task.progressPercent"
              :show-text="false"
              :stroke-width="4"
            />
            <div class="card-foot">
              <div v-if="task.projectIds.length" class="tags">
                <DeskTooltip
                  v-for="projectId in task.projectIds"
                  :key="projectId"
                  :content="projectName(projectId)"
                  placement="top"
                >
                  <span class="tag">{{ projectName(projectId) }}</span>
                </DeskTooltip>
              </div>
              <span class="card-time">{{ formatDateTime(taskTime(task)) || '-' }}</span>
            </div>
          </div>
          <div v-if="tasksOf(column.status).length === 0" class="column-empty">
            {{ t('bot.task.emptyColumn') }}
          </div>
        </div>
      </section>
    </div>

    <el-drawer
      v-model="detailVisible"
      :title="t('bot.task.detail.title')"
      size="720px"
      append-to-body
    >
      <div v-if="selected" class="detail">
        <section class="detail-box">
          <div class="box-title">{{ t('bot.task.detail.basic') }}</div>
          <div class="info-grid">
            <div class="info-item info-full">
              <span class="info-label">{{ t('bot.task.detail.name') }}</span>
              <span class="info-value info-title">{{ selected.title }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.progress') }}</span>
              <div class="info-value progress-value">
                <span>{{ successCount(selected) }}/{{ selected.plan.length }} · {{ selected.progressPercent }}%</span>
                <el-progress
                  :percentage="selected.progressPercent"
                  :show-text="false"
                  :stroke-width="4"
                />
              </div>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.status') }}</span>
              <span class="info-value">
                <el-tag size="small" :type="statusType(selected.status)">
                  {{ statusLabel(selected.status) }}
                </el-tag>
              </span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.startedAt') }}</span>
              <span class="info-value">{{ formatDateTimeSeconds(selected.startedAt) || '-' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.endedAt') }}</span>
              <span class="info-value">{{ formatDateTimeSeconds(selected.endedAt) || '-' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.timeoutSetting') }}</span>
              <span class="info-value">{{ timeoutText(selected) }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.duration') }}</span>
              <span class="info-value">{{ durationText(selected) }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.progressFailCount') }}</span>
              <span class="info-value">{{ selected.progressFailCount }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">{{ t('bot.task.detail.replanCount') }}</span>
              <span class="info-value">{{ selected.replanCount }}</span>
            </div>
          </div>
        </section>

        <section class="detail-box">
          <div class="box-title">{{ t('bot.task.detail.overallGoal') }}</div>
          <div class="goal-block">
            <span class="info-label">{{ t('bot.task.detail.goal') }}</span>
            <div class="box-text">{{ selected.goal }}</div>
          </div>
          <div class="box-sub goal-block">
            <span class="info-label">{{ t('bot.task.detail.acceptance') }}</span>
            <div class="box-text">{{ selected.acceptance || '-' }}</div>
          </div>
        </section>

        <section class="detail-box">
          <div class="box-title">{{ t('bot.task.detail.steps') }}</div>
          <div v-if="!selected.plan.length" class="empty-text">{{ t('bot.task.notPlanned') }}</div>
          <div v-for="step in selected.plan" :key="step.no" class="step-card">
            <div class="step-head">
              <span class="step-no">#{{ step.no }}</span>
              <el-tooltip placement="top" effect="light" popper-class="desk-text-popper" :show-after="200">
                <template #content>
                  <div class="desk-text-content">{{ step.title }}</div>
                </template>
                <span class="step-title">{{ step.title }}</span>
              </el-tooltip>
              <el-tag
                size="small"
                :type="stepStatusType(stepState(selected, step.no)?.status ?? 'pending')"
              >
                {{ t(`bot.task.stepStatus.${stepState(selected, step.no)?.status ?? 'pending'}`) }}
              </el-tag>
            </div>
            <div class="step-meta">
              <span>{{ t('bot.task.detail.stepProject') }}：{{ projectName(step.projectId) }}</span>
              <span v-if="bindingOf(step.projectId)">
                {{ t('bot.task.detail.stepAgent') }}：{{
                  agentName(bindingOf(step.projectId)!.agentId)
                }}
              </span>
              <span>
                {{ t('bot.task.detail.stepAttempts') }}：{{
                  stepState(selected, step.no)?.attempts ?? 0
                }}
              </span>
            </div>
            <div class="step-block">
              <span class="info-label">{{ t('bot.task.detail.stepGoal') }}</span>
              <div class="box-text">{{ step.goal }}</div>
            </div>
            <div class="step-block">
              <span class="info-label">{{ t('bot.task.detail.acceptance') }}</span>
              <div class="box-text">{{ step.acceptance || '-' }}</div>
            </div>
            <div v-if="stepState(selected, step.no)?.progress" class="step-block">
              <span class="info-label">{{ t('bot.task.detail.stepResult') }}</span>
              <div class="box-text">{{ stepState(selected, step.no)?.progress }}</div>
            </div>
            <div class="step-foot">
              <el-button
                v-if="stepState(selected, step.no)?.sessionId"
                size="small"
                type="primary"
                plain
                @click="openSession(stepState(selected, step.no)!.sessionId)"
              >
                {{ t('bot.task.detail.openSession') }}
              </el-button>
              <span v-else class="muted">{{ t('bot.task.detail.noSession') }}</span>
            </div>
          </div>
        </section>

        <div class="detail-actions">
          <el-button v-if="selected && isActiveTask(selected)" plain @click="cancelTask(selected)">
            {{ t('bot.task.detail.cancel') }}
          </el-button>
          <el-button type="danger" plain @click="removeTask(selected)">
            {{ t('bot.task.detail.delete') }}
          </el-button>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
.bot-board {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--desk-surface-content);
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 28px 0;
}

.search {
  width: 320px;
}

.filter-label {
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
}

.filter-dates {
  display: inline-flex;
  width: 280px;
}

.filter-dates :deep(.el-date-editor) {
  width: 100%;
}

.board {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: stretch;
  gap: 12px;
  overflow: auto;
  padding: 12px 28px 24px;
}

.column {
  flex: 1 0 200px;
  max-width: 320px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.column-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--desk-border);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.column-title {
  font-size: var(--desk-font-xs);
  font-weight: 600;
}

.column-count {
  margin-left: auto;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.column-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  overflow: auto;
}

.task-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-content);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--desk-motion-fast) var(--desk-motion-ease), box-shadow var(--desk-motion-fast) var(--desk-motion-ease);
}

.task-card:hover {
  border-color: var(--desk-primary);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--desk-primary) 12%, transparent);
}

.card-head {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.task-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: var(--desk-font-xs);
  font-weight: 600;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-menu {
  display: inline-flex;
  flex-shrink: 0;
  margin: -4px -6px -4px 0;
}

.card-menu-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--desk-radius-sm);
  background: transparent;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-base);
  cursor: pointer;
}

.card-menu-btn:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.progress-text {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.tags {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.tag {
  max-width: 100%;
  overflow: hidden;
  padding: 1px 6px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-surface-panel);
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.card-time {
  flex-shrink: 0;
  margin-left: auto;
  white-space: nowrap;
}

.column-empty {
  padding: 18px 8px;
  border: 1px dashed var(--desk-border);
  border-radius: var(--desk-radius-md);
  text-align: center;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

/* 任务详情：按「基础信息 → 任务目标 → 步骤进展」三块展示 */
.detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  font-size: var(--desk-font-xs);
}

.detail-box {
  padding: 14px 16px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.box-title {
  margin-bottom: 10px;
  font-weight: 600;
  color: var(--desk-text);
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
}

.info-full {
  grid-column: 1 / -1;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.info-label {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.info-value {
  min-width: 0;
  color: var(--desk-text);
  line-height: 1.5;
  word-break: break-word;
}

.info-title {
  font-size: var(--desk-font-base);
  font-weight: 600;
  line-height: 1.5;
}

.progress-value {
  display: flex;
  align-items: center;
  gap: 8px;
}

.progress-value :deep(.el-progress) {
  flex: 1;
  min-width: 0;
}

.box-text {
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.goal-block .info-label {
  display: block;
  margin-bottom: 4px;
}

.box-sub {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--desk-border);
}

.box-sub .info-label {
  display: block;
  margin-bottom: 4px;
}

.empty-text,
.muted {
  color: var(--desk-text-tertiary);
}

.step-card {
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-content);
}

.step-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.step-no {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
}

.step-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.step-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 6px;
  color: var(--desk-text-tertiary);
  line-height: 1.5;
}

.step-block {
  margin-top: 10px;
}

.step-block .info-label {
  display: block;
  margin-bottom: 3px;
}

.step-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--desk-border);
}

.detail-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
