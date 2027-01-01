<!--
  PublicSchedulePanel（用户端定时任务：顶部任务列表 / 任务日志 两个 Tab，仅查看自己的任务）
  @author xxl-ai 2026-01-01
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { publicScheduleApi } from '../api'
import ScheduleTaskFormDrawer from './ScheduleTaskFormDrawer.vue'
import { describeScheduleExpression } from '../utils/ruleText'
import { buildDateRangeShortcuts, dayRangeBounds, formatDateTime } from '../utils/time'
import type { ScheduleLog, ScheduledTask } from '../types'

const props = defineProps<{ uuid: string; visitorId: string }>()
const emit = defineEmits<{ openSession: [sessionId: number] }>()

/* 当前可见列表的轮询间隔（毫秒） */
const POLL_INTERVAL_MILLIS = 5000

/* 轮询定时器；页面不可见、切换 tab 或卸载时清理 */
let pollTimer: number | undefined

// ---------------------- 响应式数据 ----------------------

const activeTab = ref<'tasks' | 'logs'>('tasks')
const tabOptions = computed(() => [
  { label: t('business.schedule.nav.task'), value: 'tasks' },
  { label: t('business.schedule.nav.log'), value: 'logs' }
])

function onTabChange(value: string | number | boolean): void {
  if (value === 'logs') {
    loadLogs()
  } else {
    loadTasks()
  }
  // 切换 tab 后按当前可见列表继续轮询
  startPolling()
}
const taskLoading = ref(false)
const logLoading = ref(false)
const tasks = ref<ScheduledTask[]>([])
const taskOptions = ref<ScheduledTask[]>([])
const taskName = ref('')
const taskTotal = ref(0)
const taskPageNum = ref(1)
const taskPageSize = ref(10)
const logs = ref<ScheduleLog[]>([])
const logTotal = ref(0)
const logPageNum = ref(1)
const logPageSize = ref(10)
const logTaskId = ref<number | undefined>(undefined)
const logDateRange = ref<[string, string] | null>(null)
const logDateShortcuts = buildDateRangeShortcuts()
const formVisible = ref(false)
const formDraft = ref<ScheduledTask | null>(null)
const clearState = ref<{
  visible: boolean
  loading: boolean
  taskId?: number
  dates: [string, string] | null
}>({ visible: false, loading: false, taskId: undefined, dates: null })

// ---------------------- 数据加载 ----------------------

function statusTagType(status?: string): 'primary' | 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'success') return 'success'
  if (status === 'failed') return 'danger'
  if (status === 'skipped') return 'warning'
  if (status === 'running') return 'primary'
  return 'info'
}

function loadTasks(silent?: boolean) {
  if (!props.uuid || !props.visitorId) return
  if (silent !== true) taskLoading.value = true
  const pageNum = taskPageNum.value
  publicScheduleApi
    .pageList({
      pageNum,
      pageSize: taskPageSize.value,
      uuid: props.uuid,
      visitorId: props.visitorId,
      name: taskName.value.trim() || undefined
    })
    .then((response) => {
      const total = response.data.total
      const lastPage = Math.max(1, Math.ceil(total / taskPageSize.value))
      // 当前页因删除等操作变空时回到最后一页，保证操作后仍停留在有效页面
      if (pageNum > lastPage) {
        taskPageNum.value = lastPage
        loadTasks()
        return
      }
      tasks.value = response.data.data
      taskTotal.value = total
    })
    .catch(() => {})
    .finally(() => {
      if (silent !== true) taskLoading.value = false
    })
}

function loadLogs(silent?: boolean) {
  if (!props.uuid || !props.visitorId) return
  if (silent !== true) logLoading.value = true
  const pageNum = logPageNum.value
  publicScheduleApi
    .logPageList({
      pageNum,
      pageSize: logPageSize.value,
      uuid: props.uuid,
      visitorId: props.visitorId,
      taskId: logTaskId.value,
      ...dayRangeBounds(logDateRange.value)
    })
    .then((response) => {
      const total = response.data.total
      const lastPage = Math.max(1, Math.ceil(total / logPageSize.value))
      if (pageNum > lastPage) {
        logPageNum.value = lastPage
        loadLogs()
        return
      }
      logs.value = response.data.data
      logTotal.value = total
    })
    .catch(() => {})
    .finally(() => {
      if (silent !== true) logLoading.value = false
    })
}

/* 静默刷新当前展示的列表（任务列表或任务日志） */
function refreshVisibleList(silent = false): void {
  if (activeTab.value === 'logs') {
    loadLogs(silent)
  } else {
    loadTasks(silent)
  }
}

/* 停止轮询 */
function stopPolling(): void {
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer)
    pollTimer = undefined
  }
}

/* 开始轮询：仅在页面可见时运行 */
function startPolling(): void {
  stopPolling()
  if (!props.uuid || !props.visitorId || document.visibilityState !== 'visible') return
  pollTimer = window.setInterval(() => {
    refreshVisibleList(true)
  }, POLL_INTERVAL_MILLIS)
}

/* 页面可见性变化：隐藏时停止轮询，恢复时立即刷新并重新轮询 */
function handleVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    refreshVisibleList(true)
    startPolling()
  } else {
    stopPolling()
  }
}

// ---------------------- 数据操作 ----------------------

function openCreate() {
  formDraft.value = null
  formVisible.value = true
}

function openEdit(task: ScheduledTask) {
  formDraft.value = task
  formVisible.value = true
}

/* 行内「更多」菜单：修改 / 删除收纳到下拉，与 Desk 交互保持一致 */
function onRowCommand(command: string | number | object, task: ScheduledTask) {
  if (command === 'edit') {
    openEdit(task)
  } else if (command === 'delete') {
    removeTask(task)
  }
}

function onSaved() {
  loadTaskOptions()
  loadTasks()
  loadLogs()
}

function runNow(task: ScheduledTask) {
  publicScheduleApi
    .runNow(props.uuid, props.visitorId, task.id)
    .then(() => {
      modal.msgSuccess(t('business.schedule.runStarted'))
      loadTasks()
    })
    .catch(() => {})
}

function onToggle(task: ScheduledTask, value: string | number | boolean) {
  const enabled = Boolean(value)
  publicScheduleApi
    .setEnabled(props.uuid, props.visitorId, task.id, enabled)
    .then(() => {
      task.triggerEnabled = enabled ? 1 : 0
      loadTasks()
    })
    .catch(() => {})
}

function removeTask(task: ScheduledTask) {
  modal
    .confirm(t('business.schedule.confirmDelete', [task.name]))
    .then(() =>
      publicScheduleApi.delete({ uuid: props.uuid, visitorId: props.visitorId, ids: [task.id] })
    )
    .then(() => {
      modal.msgSuccess(t('common.deleteSuccess'))
      loadTaskOptions()
      loadTasks()
      loadLogs()
    })
    .catch(() => {})
}

/** 加载任务下拉选项（不随任务列表分页变化） */
function loadTaskOptions() {
  if (!props.uuid || !props.visitorId) return
  publicScheduleApi
    .pageList({ pageNum: 1, pageSize: 200, uuid: props.uuid, visitorId: props.visitorId })
    .then((response) => {
      taskOptions.value = response.data.data
    })
    .catch(() => {})
}

function openClear() {
  clearState.value = {
    visible: true,
    loading: false,
    taskId: logTaskId.value,
    dates: logDateRange.value ? [logDateRange.value[0], logDateRange.value[1]] : null
  }
}

function submitClear() {
  const bounds = dayRangeBounds(clearState.value.dates)
  if (!clearState.value.taskId && !bounds.startTime && !bounds.endTime) {
    modal.msgWarning(t('business.schedule.logs.clearRequired'))
    return
  }
  clearState.value.loading = true
  publicScheduleApi
    .clearLogs({
      uuid: props.uuid,
      visitorId: props.visitorId,
      taskId: clearState.value.taskId,
      ...bounds
    })
    .then((response) => {
      const count = Number(response.data || 0)
      modal.msgSuccess(count > 0 ? t('business.schedule.logs.clearDone', [count]) : t('business.schedule.logs.clearNone'))
      clearState.value.visible = false
      loadLogs()
    })
    .catch(() => {})
    .finally(() => {
      clearState.value.loading = false
    })
}

function filterLogsByTask(taskId?: number) {
  logTaskId.value = taskId
  activeTab.value = 'logs'
  logPageNum.value = 1
  loadLogs()
}

function handleTaskQuery() {
  taskPageNum.value = 1
  loadTasks()
}

/** 下次运行时间文案：列表与 title 共用 */
function nextRunText(task: ScheduledTask): string {
  return task.triggerEnabled === 1 && task.nextRunAt
    ? t('business.schedule.nextRun', [formatDateTime(task.nextRunAt)])
    : t('business.schedule.nextRunNone')
}

watch(
  () => [props.uuid, props.visitorId],
  () => {
    taskName.value = ''
    taskPageNum.value = 1
    logPageNum.value = 1
    loadTaskOptions()
    loadTasks()
    loadLogs()
  }
)

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  startPolling()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopPolling()
})

loadTaskOptions()
loadTasks()
loadLogs()
</script>

<template>
  <section class="public-schedule-panel">
    <div class="schedule-tabs">
      <el-segmented v-model="activeTab" :options="tabOptions" class="schedule-tab-segmented" @change="onTabChange" />
    </div>

    <div v-if="activeTab === 'tasks'" class="schedule-content">
      <div class="schedule-toolbar task-toolbar">
        <div class="task-filter">
          <el-input
            v-model="taskName"
            clearable
            :placeholder="t('common.inputPlaceholder', [t('business.schedule.fields.name')])"
            style="width: 220px"
            @keyup.enter="handleTaskQuery"
            @clear="handleTaskQuery"
          />
          <el-button type="primary" icon="Search" @click="handleTaskQuery">{{ t('business.schedule.query') }}</el-button>
        </div>
        <el-button type="primary" plain icon="Plus" @click="openCreate">{{ t('business.schedule.new') }}</el-button>
      </div>
      <el-table v-loading="taskLoading" :data="tasks" height="100%">
        <el-table-column :label="t('business.schedule.fields.name')" min-width="260">
          <template #default="{ row }">
            <div class="task-name" :title="row.name">{{ row.name }}</div>
            <div class="task-prompt" :title="row.handlePrompt">{{ row.handlePrompt }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.schedule')" width="200">
          <template #default="{ row }">
            <div class="schedule-text" :title="describeScheduleExpression(row.triggerExpression)">{{ describeScheduleExpression(row.triggerExpression) }}</div>
            <div class="sub-text" :title="nextRunText(row as ScheduledTask)">{{ nextRunText(row as ScheduledTask) }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.enabled')" width="100" align="center">
          <template #default="{ row }">
            <el-switch :model-value="row.triggerEnabled" :active-value="1" :inactive-value="0" @change="(val: string | number | boolean) => onToggle(row as ScheduledTask, val)" />
          </template>
        </el-table-column>
        <el-table-column :label="t('common.operation')" width="200" align="left" fixed="right">
          <template #default="{ row }">
            <div class="row-actions" @click.stop>
              <el-button link class="op-neutral" @click="runNow(row as ScheduledTask)">{{ t('business.schedule.actions.runNow') }}</el-button>
              <el-button link class="op-neutral" @click="filterLogsByTask(row.id)">{{ t('business.schedule.actions.logs') }}</el-button>
              <el-tooltip :content="t('common.more')" placement="top">
                <el-dropdown trigger="click" popper-class="schedule-row-more-popper" @command="(command: string | number | object) => onRowCommand(command, row as ScheduledTask)">
                  <button class="row-more-trigger" type="button" :aria-label="t('common.more')">
                    <el-icon><MoreFilled /></el-icon>
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="edit">{{ t('common.modify') }}</el-dropdown-item>
                      <el-dropdown-item command="delete" divided class="row-danger-item">{{ t('common.delete') }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </el-tooltip>
            </div>
          </template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-show="taskTotal > 0"
          v-model:current-page="taskPageNum"
          v-model:page-size="taskPageSize"
          :total="taskTotal"
          layout="total, prev, pager, next"
          background
          @current-change="() => loadTasks()"
        />
      </div>
    </div>

    <div v-else class="schedule-content">
      <div class="schedule-toolbar log-toolbar">
        <div class="log-filter">
          <el-select v-model="logTaskId" clearable :placeholder="t('business.schedule.logs.allTasks')" style="width: 180px" @change="() => { logPageNum = 1; loadLogs() }">
            <el-option v-for="item in taskOptions" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
          <el-date-picker
            v-model="logDateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            :start-placeholder="t('business.schedule.logs.rangeStart')"
            :end-placeholder="t('business.schedule.logs.rangeEnd')"
            :shortcuts="logDateShortcuts"
            unlink-panels
            style="width: 240px"
            @change="() => { logPageNum = 1; loadLogs() }"
          />
          <el-button type="primary" icon="Search" @click="() => { logPageNum = 1; loadLogs() }">{{ t('business.schedule.query') }}</el-button>
        </div>
        <el-button type="danger" plain icon="Delete" @click="openClear">{{ t('business.schedule.actions.clearLogs') }}</el-button>
      </div>
      <el-table v-loading="logLoading" :data="logs" height="100%">
        <el-table-column :label="t('business.schedule.logs.task')" min-width="220" :show-overflow-tooltip="true">
          <template #default="{ row }">{{ row.taskName || t('business.schedule.logs.unknownTask') }}</template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.logs.triggerType')" min-width="95" align="center">
          <template #default="{ row }">{{ t(`business.schedule.logTrigger.${row.triggerType}` as never) }}</template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.status')" min-width="100" align="center">
          <template #default="{ row }">
            <template v-if="row.handleStatus">
              <el-tooltip v-if="row.handleError" :content="row.handleError" placement="top">
                <el-tag size="small" :type="statusTagType(row.handleStatus)">{{ t(`business.schedule.logStatus.${row.handleStatus}` as never) }}</el-tag>
              </el-tooltip>
              <el-tag v-else size="small" :type="statusTagType(row.handleStatus)">{{ t(`business.schedule.logStatus.${row.handleStatus}` as never) }}</el-tag>
            </template>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.logs.session')" min-width="220" :show-overflow-tooltip="true">
          <template #default="{ row }">{{ row.sessionTitle || (row.handleSessionId ? `#${row.handleSessionId}` : '-') }}</template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.logs.triggerTime')" prop="addTime" min-width="170" align="center" />
        <el-table-column :label="t('common.operation')" width="120" align="left" fixed="right">
          <template #default="{ row }">
            <el-button link class="op-neutral" :disabled="!row.handleSessionId" @click="emit('openSession', row.handleSessionId)">{{ t('business.schedule.openSession') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-show="logTotal > 0"
          v-model:current-page="logPageNum"
          v-model:page-size="logPageSize"
          :total="logTotal"
          layout="total, prev, pager, next"
          background
          @current-change="() => loadLogs()"
          @size-change="() => { logPageNum = 1; loadLogs() }"
        />
      </div>
    </div>

    <el-dialog v-model="clearState.visible" :title="t('business.schedule.logs.clearTitle')" width="520px" append-to-body>
      <el-form label-width="90px">
        <el-form-item :label="t('business.schedule.logs.task')">
          <el-select v-model="clearState.taskId" clearable filterable :placeholder="t('business.schedule.logs.allTasks')" style="width: 100%">
            <el-option v-for="item in taskOptions" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('business.schedule.logs.triggerTime')">
          <el-date-picker
            v-model="clearState.dates"
            type="daterange"
            value-format="YYYY-MM-DD"
            :start-placeholder="t('business.schedule.logs.rangeStart')"
            :end-placeholder="t('business.schedule.logs.rangeEnd')"
            :shortcuts="logDateShortcuts"
            unlink-panels
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <div class="clear-tip">{{ t('business.schedule.logs.clearTip') }}</div>
      <template #footer>
        <el-button @click="clearState.visible = false">{{ t('modal.cancelButton') }}</el-button>
        <el-button type="danger" :loading="clearState.loading" @click="submitClear">{{ t('business.schedule.logs.clearSubmit') }}</el-button>
      </template>
    </el-dialog>

    <ScheduleTaskFormDrawer v-model:visible="formVisible" :draft="formDraft" mode="public" :uuid="uuid" :visitor-id="visitorId" @saved="onSaved" />
  </section>
</template>

<style scoped lang="scss">
.public-schedule-panel {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--ac-surface, var(--el-bg-color));
  color: var(--ac-text, var(--el-text-color-primary));
  overflow: hidden;
}
.schedule-tabs {
  flex-shrink: 0;
  padding: 12px 20px;
  display: flex;
  justify-content: flex-start;
  background: var(--ac-surface, var(--el-bg-color));
  border-bottom: 1px solid var(--ac-border-soft, var(--el-border-color-lighter));
}

.schedule-tab-segmented {
  --el-segmented-bg-color: var(--ac-segmented-bg);
  --el-segmented-item-selected-bg-color: var(--ac-segmented-selected-bg);
  --el-segmented-item-selected-color: var(--ac-segmented-selected-color);
  --el-segmented-color: var(--ac-segmented-color);
  border-radius: 10px;
  padding: 3px;

  :deep(.el-segmented__item) {
    border-radius: 8px;
    padding: 0 20px;
    height: 32px;
    line-height: 32px;
    font-size: 14px;
  }

  :deep(.el-segmented__item-selected) {
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }
}
.schedule-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 16px 20px;
}
.schedule-toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-bottom: 12px;
}
.task-toolbar,
.log-toolbar {
  justify-content: space-between;
}
.task-filter {
  display: flex;
  align-items: center;
  gap: 10px;
}
.log-filter {
  display: flex;
  align-items: center;
  gap: 10px;
}
.clear-tip {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.task-name {
  font-weight: 500;
}
.schedule-text,
.task-name,
.task-prompt,
.sub-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.task-prompt,
.sub-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
/* 行内操作：统一间距与按钮内边距，与 Desk 操作列密度一致 */
.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
}
.row-actions .el-button {
  margin-left: 0;
  padding: 4px 6px;
}
/* 操作链接统一中性色，hover 柔和主色；删除保持 danger 红 */
.op-neutral {
  color: var(--ac-text-regular);
}
.op-neutral:hover,
.op-neutral:focus-visible {
  color: var(--ac-primary);
}
/* 行内「更多」触发器：与文字按钮同一高度与密度 */
.row-more-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ac-text-regular);
  font-size: 14px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.row-more-trigger:hover {
  background: var(--el-fill-color-light);
  color: var(--ac-primary);
}
/* 下拉菜单「删除」项危险色（下拉层 teleport 到 body，经 popper-class 限定作用域） */
:global(.schedule-row-more-popper .el-dropdown-menu__item.row-danger-item:not(.is-disabled)) {
  color: var(--el-color-danger);
}
:global(.schedule-row-more-popper .el-dropdown-menu__item.row-danger-item:not(.is-disabled):hover),
:global(.schedule-row-more-popper .el-dropdown-menu__item.row-danger-item:not(.is-disabled):focus) {
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger);
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
