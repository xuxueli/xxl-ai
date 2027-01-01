<!--
  ScheduleLog（定时任务-任务日志，管理端）
  @author xxl-ai 2026-01-01
-->
<template>
  <div class="app-container">
    <div class="content-inner">
      <el-form :model="queryParams" ref="queryRef" :inline="true" label-width="auto" v-show="table.showSearch">
        <el-form-item :label="t('business.schedule.logs.task')" prop="taskId">
          <el-select v-model="queryParams.taskId" clearable filterable :placeholder="t('business.schedule.logs.allTasks')" style="width: 200px" @change="handleQuery">
            <el-option v-for="item in taskOptions" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('business.schedule.fields.visitorId')" prop="visitorId">
          <el-input v-model="queryParams.visitorId" :placeholder="t('common.inputPlaceholder', [t('business.schedule.fields.visitorId')])" clearable style="width: 180px" @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item :label="t('business.schedule.logs.triggerTime')">
          <el-date-picker v-model="dateRange" type="daterange" value-format="YYYY-MM-DD" :start-placeholder="t('business.schedule.logs.rangeStart')" :end-placeholder="t('business.schedule.logs.rangeEnd')" :shortcuts="logDateShortcuts" unlink-panels style="width: 240px" @change="handleQuery" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" icon="Search" @click="handleQuery">{{ t('common.search') }}</el-button>
          <el-button icon="Refresh" @click="resetQuery">{{ t('common.reset') }}</el-button>
        </el-form-item>
      </el-form>

      <el-row :gutter="10" class="mb8">
        <el-col :span="1.5">
          <el-button type="danger" plain icon="Delete" @click="openClear" v-hasPermi="['schedule:default']">{{ t('business.schedule.actions.clearLogs') }}</el-button>
        </el-col>
        <RightToolbar v-model:showSearch="table.showSearch" @queryTable="getList" />
      </el-row>

      <el-table v-loading="table.loading" :data="table.list">
        <el-table-column :label="t('business.schedule.logs.task')" align="left" min-width="170" :show-overflow-tooltip="true">
          <template #default="{ row }">{{ row.taskName || t('business.schedule.logs.unknownTask') }}</template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.visitorId')" align="left" prop="visitorId" min-width="150" :show-overflow-tooltip="true" />
        <el-table-column :label="t('business.schedule.fields.agent')" align="left" prop="agentName" min-width="130" :show-overflow-tooltip="true" />
        <el-table-column :label="t('business.schedule.logs.triggerType')" align="left" width="110">
          <template #default="{ row }">{{ t(`business.schedule.logTrigger.${row.triggerType}` as never) }}</template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.status')" align="left" width="120">
          <template #default="{ row }">
            <el-tooltip v-if="row.handleError" :content="row.handleError" placement="top">
              <el-tag size="small" :type="statusTagType(row.handleStatus)">{{ t(`business.schedule.logStatus.${row.handleStatus}` as never) }}</el-tag>
            </el-tooltip>
            <el-tag v-else size="small" :type="statusTagType(row.handleStatus)">{{ t(`business.schedule.logStatus.${row.handleStatus}` as never) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.logs.session')" align="left" min-width="180" :show-overflow-tooltip="true">
          <template #default="{ row }">
            <span v-if="row.handleSessionId">{{ row.sessionTitle || `#${row.handleSessionId}` }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.logs.triggerTime')" align="left" prop="addTime" width="170" />
        <el-table-column :label="t('common.operation')" align="left" width="130">
          <template #default="{ row }">
            <el-button link type="primary" icon="View" :disabled="!row.handleSessionId" @click="openSession(row as ScheduleLog)" v-hasPermi="['schedule:default']">{{ t('business.schedule.openSession') }}</el-button>
          </template>
        </el-table-column>
      </el-table>

      <Pagination v-show="table.total > 0" :total="table.total" v-model:page="queryParams.pageNum" v-model:limit="queryParams.pageSize" @pagination="getList" />
    </div>

    <el-dialog v-model="clearState.visible" :title="t('business.schedule.logs.clearTitle')" width="520px" append-to-body>
      <el-form label-width="90px">
        <el-form-item :label="t('business.schedule.logs.task')">
          <el-select v-model="clearState.taskId" clearable filterable :placeholder="t('business.schedule.logs.allTasks')" style="width: 100%">
            <el-option v-for="item in taskOptions" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('business.schedule.logs.triggerTime')">
          <el-date-picker v-model="clearState.dates" type="daterange" value-format="YYYY-MM-DD" :start-placeholder="t('business.schedule.logs.rangeStart')" :end-placeholder="t('business.schedule.logs.rangeEnd')" :shortcuts="logDateShortcuts" unlink-panels style="width: 100%" />
        </el-form-item>
      </el-form>
      <div class="clear-tip">{{ t('business.schedule.logs.clearTip') }}</div>
      <template #footer>
        <el-button @click="clearState.visible = false">{{ t('modal.cancelButton') }}</el-button>
        <el-button type="danger" :loading="clearState.loading" @click="submitClear">{{ t('business.schedule.logs.clearSubmit') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'ScheduleLog' })
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { Pagination, RightToolbar } from '@/components'
import { scheduleApi } from '../api'
import { buildDateRangeShortcuts, dayRangeBounds } from '../utils/time'
import type { FormInstance } from 'element-plus'
import type { ScheduleLog, ScheduledTask } from '../types'
import type { TableState } from '@/types'

// ---------------------- 响应式数据 ----------------------

const route = useRoute()
const router = useRouter()
const queryRef = ref<FormInstance>()
const taskOptions = ref<ScheduledTask[]>([])
const dateRange = ref<[string, string] | null>(null)
const logDateShortcuts = buildDateRangeShortcuts()

const queryParams = ref<{
  pageNum: number
  pageSize: number
  taskId?: number
  visitorId?: string
}>({
  pageNum: 1,
  pageSize: 10,
  taskId: Number(route.query.taskId) || undefined,
  visitorId: undefined
})

const table = ref<TableState<ScheduleLog>>({ list: [], total: 0, loading: true, showSearch: true, ids: [], multiple: true })
const clearState = ref<{ visible: boolean; loading: boolean; taskId?: number; dates: [string, string] | null }>({
  visible: false,
  loading: false,
  taskId: undefined,
  dates: null
})

// ---------------------- 分页检索 ----------------------

function statusTagType(status?: string): 'primary' | 'success' | 'warning' | 'danger' | 'info' {
  if (status === 'running') return 'primary'
  if (status === 'success') return 'success'
  if (status === 'skipped') return 'warning'
  if (status === 'failed') return 'danger'
  return 'info'
}

function loadTaskOptions() {
  scheduleApi
    .pageList({ pageNum: 1, pageSize: 200 })
    .then((response) => {
      taskOptions.value = response.data.data
    })
    .catch(() => {})
}

function getList() {
  const bounds = dayRangeBounds(dateRange.value)
  table.value.loading = true
  scheduleApi
    .logPageList({
      pageNum: queryParams.value.pageNum,
      pageSize: queryParams.value.pageSize,
      taskId: queryParams.value.taskId,
      visitorId: queryParams.value.visitorId,
      ...bounds
    })
    .then((response) => {
      table.value.list = response.data.data
      table.value.total = response.data.total
    })
    .catch(() => {})
    .finally(() => {
      table.value.loading = false
    })
}

function handleQuery() {
  queryParams.value.pageNum = 1
  getList()
}

function resetQuery() {
  queryRef.value?.resetFields()
  dateRange.value = null
  queryParams.value.taskId = undefined
  handleQuery()
}

// ---------------------- 数据操作（删改） ----------------------

function openSession(row: ScheduleLog) {
  router.push({ path: '/session', query: { sessionId: String(row.handleSessionId) } })
}

function openClear() {
  clearState.value = { visible: true, loading: false, taskId: queryParams.value.taskId, dates: null }
}

function submitClear() {
  if (!clearState.value.taskId && !clearState.value.dates) {
    modal.msgWarning(t('business.schedule.logs.clearRequired'))
    return
  }
  clearState.value.loading = true
  const bounds = dayRangeBounds(clearState.value.dates)
  scheduleApi
    .clearLogs({ taskId: clearState.value.taskId, ...bounds })
    .then((response) => {
      const count = Number(response.data || 0)
      modal.msgSuccess(count > 0 ? t('business.schedule.logs.clearDone', [count]) : t('business.schedule.logs.clearNone'))
      clearState.value.visible = false
      getList()
    })
    .catch(() => {})
    .finally(() => {
      clearState.value.loading = false
    })
}

// ---------------------- 页面初始化 ----------------------

loadTaskOptions()
getList()
</script>

<style scoped>
.clear-tip {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
</style>
