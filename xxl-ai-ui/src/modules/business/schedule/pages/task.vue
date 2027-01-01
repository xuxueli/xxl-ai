<!--
  ScheduleTask（定时任务-任务列表，管理端）
  @author xxl-ai 2026-01-01
-->
<template>
  <div class="app-container">
    <div class="content-inner">
      <el-form :model="queryParams" ref="queryRef" :inline="true" label-width="auto" v-show="table.showSearch">
        <el-form-item :label="t('business.schedule.fields.agent')" prop="agentId">
          <el-select v-model="queryParams.agentId" :placeholder="t('common.selectPlaceholder')" clearable filterable style="width: 180px" @change="handleQuery">
            <el-option v-for="a in agentOptions" :key="a.id" :label="a.name" :value="a.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('business.schedule.fields.visitorId')" prop="visitorId">
          <el-input v-model="queryParams.visitorId" :placeholder="t('common.inputPlaceholder', [t('business.schedule.fields.visitorId')])" clearable style="width: 190px" @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item :label="t('business.schedule.fields.name')" prop="name">
          <el-input v-model="queryParams.name" :placeholder="t('common.inputPlaceholder', [t('business.schedule.fields.name')])" clearable style="width: 190px" @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" icon="Search" @click="handleQuery">{{ t('common.search') }}</el-button>
          <el-button icon="Refresh" @click="resetQuery">{{ t('common.reset') }}</el-button>
        </el-form-item>
      </el-form>

      <el-row :gutter="10" class="mb8">
        <el-col :span="1.5">
          <el-button type="primary" plain icon="Plus" @click="openCreate" v-hasPermi="['schedule:default']">{{ t('common.add') }}</el-button>
        </el-col>
        <el-col :span="1.5">
          <el-button type="danger" plain icon="Delete" :disabled="table.multiple" @click="removeTask()" v-hasPermi="['schedule:default']">{{ t('common.delete') }}</el-button>
        </el-col>
        <RightToolbar v-model:showSearch="table.showSearch" @queryTable="getList" />
      </el-row>

      <el-table v-loading="table.loading" :data="table.list" @selection-change="syncSelection">
        <el-table-column type="selection" width="45" align="center" />
        <el-table-column :label="t('common.id')" prop="id" align="center" width="75" />
        <el-table-column :label="t('business.schedule.fields.name')" align="left" min-width="210" :show-overflow-tooltip="true">
          <template #default="{ row }">
            <div class="task-name">{{ row.name }}</div>
            <div class="task-prompt">{{ row.handlePrompt }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.agent')" align="left" prop="agentName" min-width="140" :show-overflow-tooltip="true" />
        <el-table-column :label="t('business.schedule.fields.visitorId')" align="left" prop="visitorId" min-width="150" :show-overflow-tooltip="true" />
        <el-table-column :label="t('business.schedule.fields.schedule')" align="left" min-width="190">
          <template #default="{ row }">
            <div>{{ describeScheduleExpression(row.triggerExpression) }}</div>
            <div class="sub-text">{{ row.triggerEnabled === 1 && row.nextRunAt ? t('business.schedule.nextRun', [formatDateTime(row.nextRunAt)]) : t('business.schedule.nextRunNone') }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('business.schedule.fields.enabled')" align="left" width="90">
          <template #default="{ row }">
            <el-switch :model-value="row.triggerEnabled" :active-value="1" :inactive-value="0" @change="(val: string | number | boolean) => onToggle(row as ScheduledTask, val)" />
          </template>
        </el-table-column>
        <el-table-column :label="t('common.operation')" align="left" width="240" class-name="small-padding fixed-width">
          <template #default="{ row }">
            <el-button link type="primary" icon="Document" @click="openLogs(row.id)" v-hasPermi="['schedule:default']">{{ t('business.schedule.openLogs') }}</el-button>
            <el-button link type="primary" icon="Edit" @click="openEdit(row as ScheduledTask)" v-hasPermi="['schedule:default']">{{ t('common.modify') }}</el-button>
            <el-button link type="primary" icon="Delete" @click="removeTask(row as ScheduledTask)" v-hasPermi="['schedule:default']">{{ t('common.delete') }}</el-button>
          </template>
        </el-table-column>
      </el-table>

      <Pagination v-show="table.total > 0" :total="table.total" v-model:page="queryParams.pageNum" v-model:limit="queryParams.pageSize" @pagination="getList" />
    </div>

    <ScheduleTaskFormDrawer v-model:visible="formState.visible" :draft="formState.draft" mode="admin" @saved="getList" />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'ScheduleTask' })
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { Pagination, RightToolbar } from '@/components'
import modal from '@/utils/modal'
import { useAgentOptions } from '@/modules/business/agent/composables/useAgentOptions'
import { scheduleApi } from '../api'
import ScheduleTaskFormDrawer from '../components/ScheduleTaskFormDrawer.vue'
import { describeScheduleExpression } from '../utils/ruleText'
import { formatDateTime } from '../utils/time'
import type { ScheduledTask, ScheduledTaskQuery } from '../types'
import type { FormInstance } from 'element-plus'
import type { TableState } from '@/types'

// ---------------------- 响应式数据 ----------------------

const router = useRouter()
const queryRef = ref<FormInstance>()
const { agentOptions, loadAgentOptions } = useAgentOptions()

const queryParams = ref<ScheduledTaskQuery>({
  pageNum: 1,
  pageSize: 10,
  name: undefined,
  agentId: undefined,
  visitorId: undefined
})

const table = ref<TableState<ScheduledTask>>({ list: [], total: 0, loading: true, showSearch: true, ids: [], multiple: true })
const formState = ref<{ visible: boolean; draft: ScheduledTask | null }>({ visible: false, draft: null })

// ---------------------- 分页检索 ----------------------

function getList() {
  table.value.loading = true
  scheduleApi
    .pageList(queryParams.value)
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
  handleQuery()
}

function syncSelection(selection: ScheduledTask[]) {
  table.value.ids = selection.map((item) => item.id)
  table.value.multiple = !selection.length
}

// ---------------------- 数据操作（增删改） ----------------------

function openCreate() {
  formState.value = { visible: true, draft: null }
}

function openEdit(row: ScheduledTask) {
  formState.value = { visible: true, draft: row }
}

function openLogs(taskId?: number) {
  router.push({ path: '/schedule/log', query: taskId ? { taskId: String(taskId) } : {} })
}

function onToggle(row: ScheduledTask, value: string | number | boolean) {
  const enabled = Boolean(value)
  scheduleApi
    .setEnabled(row.id, enabled)
    .then(() => {
      row.triggerEnabled = enabled ? 1 : 0
      getList()
    })
    .catch(() => {
      getList()
    })
}

function removeTask(row?: ScheduledTask) {
  const ids = row ? [row.id] : table.value.ids
  if (!ids.length) return
  const text = row
    ? t('business.schedule.confirmDelete', [row.name])
    : t('business.schedule.confirmBatchDelete', [ids.length])
  modal
    .confirm(text)
    .then(() => scheduleApi.delete(ids))
    .then(() => {
      modal.msgSuccess(t('common.deleteSuccess'))
      if (table.value.list.length === ids.length && queryParams.value.pageNum > 1) {
        queryParams.value.pageNum -= 1
      }
      getList()
    })
    .catch(() => {})
}

// ---------------------- 页面初始化 ----------------------

loadAgentOptions()
getList()
</script>

<style scoped>
.task-name {
  font-weight: 500;
}
.task-prompt {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.sub-text {
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
