/*
 * 定时任务列表：任务、会话属性、调度、状态与行内操作。
 * @author xuxueli 2026-11-15
 */
<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useScheduleStore } from '@modules/schedule/renderer'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { formatDateTime } from '@modules/common/renderer/utils/format'
import { describeScheduleExpression } from '@modules/schedule/renderer/utils/ruleText'
import { t } from '@modules/common/renderer/i18n'
import { DeskEmpty, DeskTooltip } from '@modules/common/renderer/components'
import type { ScheduledTaskDTO } from '@modules/schedule/shared'

const emit = defineEmits<{
  edit: [task: ScheduledTaskDTO]
  open: [task: ScheduledTaskDTO]
  run: [task: ScheduledTaskDTO]
  create: []
}>()

const schedule = useScheduleStore()
const project = useProjectStore()
const agent = useAgentStore()

/* 项目 / Agent 名称索引，避免表格内重复查找 */
const projectNames = computed(() =>
  Object.fromEntries(project.projects.map((item) => [item.id, item.name]))
)
const agentNames = computed(() =>
  Object.fromEntries(agent.agents.map((item) => [item.id, item.name]))
)

/* 启停切换：失败时回读列表，避免开关停在未生效状态 */
async function onToggle(task: ScheduledTaskDTO, value: string | number | boolean): Promise<void> {
  try {
    await schedule.setEnabled(task.id, Boolean(value))
  } catch (error) {
    await schedule.loadTasks().catch(() => undefined)
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 行内「更多」菜单：低频操作收纳，避免一行堆叠四个文字按钮 */
function onRowCommand(command: string | number | object, task: ScheduledTaskDTO): void {
  if (command === 'edit') {
    emit('edit', task)
  } else if (command === 'delete') {
    onDelete(task)
  }
}

/* 删除任务 */
async function onDelete(task: ScheduledTaskDTO): Promise<void> {
  try {
    await ElMessageBox.confirm(
      t('schedule.deleteConfirm', [task.name]),
      t('common.delete'),
      {
        type: 'warning',
        confirmButtonType: 'danger',
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel')
      }
    )
  } catch {
    return
  }
  try {
    await schedule.removeTask(task.id)
    ElMessage.success(t('schedule.deleted'))
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}
</script>

<template>
  <el-table
    v-loading="schedule.loading"
    :data="schedule.filteredTasks"
    style="width: 100%"
    row-key="id"
    class="schedule-table"
  >
    <el-table-column :label="t('schedule.columns.task')" min-width="220">
      <template #default="{ row }">
        <DeskTooltip :content="row.name" placement="top">
          <span class="task-name">{{ row.name }}</span>
        </DeskTooltip>
        <DeskTooltip :content="row.handlePrompt" placement="top">
          <div class="task-prompt">{{ row.handlePrompt }}</div>
        </DeskTooltip>
      </template>
    </el-table-column>

    <el-table-column :label="t('schedule.columns.session')" min-width="160">
      <template #default="{ row }">
        <div class="meta-line">{{ projectNames[row.handleProjectId] || '-' }}</div>
        <div class="meta-line muted">{{ agentNames[row.handleAgentId] || '-' }}</div>
      </template>
    </el-table-column>

    <el-table-column :label="t('schedule.columns.schedule')" min-width="170">
      <template #default="{ row }">
        <DeskTooltip :content="describeScheduleExpression(row.triggerExpression)" placement="top">
          <div class="rule-text">{{ describeScheduleExpression(row.triggerExpression) }}</div>
        </DeskTooltip>
        <div class="meta-line muted">
          {{
            row.triggerNextAt
              ? t('schedule.nextRun', [formatDateTime(row.triggerNextAt)])
              : t('schedule.nextRunNone')
          }}
        </div>
      </template>
    </el-table-column>

    <el-table-column :label="t('schedule.columns.status')" width="120">
      <template #default="{ row }">
        <div class="status-cell" @click.stop>
          <el-switch
            :model-value="row.triggerEnabled"
            @change="(value: string | number | boolean) => onToggle(row, value)"
          />
        </div>
      </template>
    </el-table-column>

    <el-table-column :label="t('schedule.columns.actions')" width="200" align="center">
      <template #default="{ row }">
        <div class="desk-row-actions" @click.stop>
          <el-button text type="primary" @click="emit('run', row)">
            {{ t('schedule.actions.runNow') }}
          </el-button>
          <el-button text type="primary" @click="emit('open', row)">
            {{ t('schedule.actions.logs') }}
          </el-button>
          <DeskTooltip :content="t('common.more')" placement="top">
            <el-dropdown trigger="click" @command="(command: string | number | object) => onRowCommand(command, row)">
              <button class="row-more-trigger" type="button" :aria-label="t('common.more')">
                <el-icon><MoreFilled /></el-icon>
              </button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="edit">{{ t('common.edit') }}</el-dropdown-item>
                  <el-dropdown-item command="delete" divided class="row-danger-item">
                    {{ t('common.delete') }}
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </DeskTooltip>
        </div>
      </template>
    </el-table-column>

    <template #empty>
      <DeskEmpty :description="t('schedule.empty')" :tip="t('schedule.emptyTip')">
        <el-button type="primary" @click="emit('create')">
          <el-icon><Plus /></el-icon>{{ t('schedule.new') }}
        </el-button>
      </DeskEmpty>
    </template>
  </el-table>
</template>

<style scoped lang="scss">
.task-name {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--desk-text);
}

.task-prompt {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.meta-line {
  font-size: var(--desk-font-sm);
  line-height: 1.5;
}

.meta-line.muted {
  color: var(--desk-text-tertiary);
}

.rule-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--desk-font-sm);
}

.status-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
