/*
 * 定时任务编辑抽屉：任务名称 → 任务指令 → 触发规则 → 会话设置方式 / 阻塞策略 / 超时 / 过期策略 → 会话属性 → 启用开关。
 *   - 触发规则以只读表达式展示，点击展开配置面板；
 *   - 会话属性与新建对话同源，默认取应用设置中的新建会话默认值。
 * @author xuxueli 2026-11-15
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { useProjectStore } from '@modules/settings/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useProviderStore } from '@modules/settings/provider/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { useScheduleStore } from '@modules/schedule/renderer'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import ScheduleRuleEditor from '@modules/schedule/renderer/components/ScheduleRuleEditor.vue'
import {
  SCHEDULE_DEFAULT_EXPRESSION,
  validateScheduleFields
} from '@modules/schedule/shared'
import {
  DEFAULT_REASONING_LEVEL,
  isReasoningModel,
  type ReasoningLevel
} from '@modules/common/shared/model'
import {
  DEFAULT_PERMISSION_MODE,
  type PermissionMode
} from '@modules/common/shared/permission'
import {
  permissionModeOptions,
  reasoningLevelOptions
} from '@modules/common/renderer/utils/sessionOptions'
import type {
  ScheduledTaskDTO,
  ScheduleExpiredPolicy,
  ScheduleSessionBlockPolicy,
  ScheduleSessionMode
} from '@modules/schedule/shared'

const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{ draft: ScheduledTaskDTO | null }>()

const project = useProjectStore()
const agent = useAgentStore()
const provider = useProviderStore()
const settings = useSettingsStore()
const schedule = useScheduleStore()

/* 表单状态 */
interface FormState {
  id: number
  name: string
  handlePrompt: string
  handleProjectId: number
  handleAgentId: number
  handleProviderId: number
  handleModelId: string
  handleReasoningLevel: ReasoningLevel
  handlePermissionMode: PermissionMode
  triggerExpression: string
  handleSessionMode: ScheduleSessionMode
  handleSessionBlockPolicy: ScheduleSessionBlockPolicy
  triggerExpiredPolicy: ScheduleExpiredPolicy
  handleTimeoutMinutes: number
  triggerEnabled: boolean
}

const form = ref<FormState>({
  id: 0,
  name: '',
  handlePrompt: '',
  handleProjectId: 0,
  handleAgentId: 0,
  handleProviderId: 0,
  handleModelId: '',
  handleReasoningLevel: DEFAULT_REASONING_LEVEL,
  handlePermissionMode: DEFAULT_PERMISSION_MODE,
  triggerExpression: SCHEDULE_DEFAULT_EXPRESSION,
  handleSessionMode: 'reuse',
  handleSessionBlockPolicy: 'skip',
  triggerExpiredPolicy: 'ignore',
  handleTimeoutMinutes: 0,
  triggerEnabled: true
})

const saving = ref(false)

/* 任务超时模式：不限时 / 自定义分钟数（切换自定义时给一个可用默认值） */
const timeoutMode = computed<'none' | 'custom'>({
  get: () => (form.value.handleTimeoutMinutes > 0 ? 'custom' : 'none'),
  set: (mode) => {
    form.value.handleTimeoutMinutes =
      mode === 'custom' ? form.value.handleTimeoutMinutes || 30 : 0
  }
})

/* 抽屉标题 */
const title = computed(() =>
  form.value.id ? t('schedule.editTitle') : t('schedule.new')
)

/* 会话属性下拉选项：与输入框复用同一份文案映射 */
const reasoningOptions = reasoningLevelOptions()
const permissionOptions = permissionModeOptions()

/* 可对话的供应商与模型（供应商域统一过滤） */
const sessionModels = computed(
  () =>
    provider.sessionProviders.find((item) => item.id === form.value.handleProviderId)?.models ?? []
)
const reasoningVisible = computed(() => {
  const model = sessionModels.value.find((item) => item.id === form.value.handleModelId)
  return model ? isReasoningModel(model) : false
})

/* 按草稿重置表单；新建时沿用新建会话默认值 */
function resetForm(): void {
  const draft = props.draft
  const defaults = settings.settings.sessionDefaults
  form.value = {
    id: draft?.id ?? 0,
    name: draft?.name ?? '',
    handlePrompt: draft?.handlePrompt ?? '',
    handleProjectId: draft?.handleProjectId ?? project.currentId ?? defaults.projectId,
    handleAgentId: draft?.handleAgentId ?? agent.currentId ?? defaults.agentId,
    handleProviderId: draft?.handleProviderId ?? defaults.providerId,
    handleModelId: draft?.handleModelId ?? defaults.modelId,
    handleReasoningLevel: draft?.handleReasoningLevel ?? defaults.reasoningLevel,
    handlePermissionMode: draft?.handlePermissionMode ?? defaults.permissionMode,
    triggerExpression: draft?.triggerExpression ?? SCHEDULE_DEFAULT_EXPRESSION,
    handleSessionMode: draft?.handleSessionMode ?? 'reuse',
    handleSessionBlockPolicy: draft?.handleSessionBlockPolicy ?? 'skip',
    triggerExpiredPolicy: draft?.triggerExpiredPolicy ?? 'ignore',
    handleTimeoutMinutes: draft?.handleTimeoutMinutes ?? 0,
    triggerEnabled: draft?.triggerEnabled ?? true
  }
  normalizeProviderAndModel()
}

/* 供应商 / 模型失效时回退首个可对话模型，避免保存后运行必失败 */
function normalizeProviderAndModel(): void {
  let target = provider.sessionProviders.find((item) => item.id === form.value.handleProviderId)
  if (!target) {
    target = provider.sessionProviders[0]
    form.value.handleProviderId = target?.id ?? 0
  }
  const models = target?.models ?? []
  if (!models.some((item) => item.id === form.value.handleModelId)) {
    form.value.handleModelId = models[0]?.id ?? ''
  }
}

/* 切换供应商：同步首个可对话模型 */
function onProviderChange(): void {
  const target = provider.sessionProviders.find((item) => item.id === form.value.handleProviderId)
  form.value.handleModelId = target?.models[0]?.id ?? ''
}

/* 打开抽屉时重置表单 */
watch(visible, (value) => {
  if (value) {
    resetForm()
  }
})

/* 保存 */
async function onSave(): Promise<void> {
  /* 名称 / 指令 / 触发规则与主进程同一校验口径 */
  const fieldError = validateScheduleFields({
    name: form.value.name,
    handlePrompt: form.value.handlePrompt,
    triggerExpression: form.value.triggerExpression
  })
  if (fieldError) {
    ElMessage.warning(t(`runtime.error.${fieldError}`))
    return
  }
  if (!form.value.handleProjectId) {
    ElMessage.warning(t('schedule.projectRequired'))
    return
  }
  if (!form.value.handleAgentId) {
    ElMessage.warning(t('schedule.agentRequired'))
    return
  }
  if (!form.value.handleModelId) {
    ElMessage.warning(t('schedule.modelRequired'))
    return
  }
  const name = form.value.name.trim()
  const handlePrompt = form.value.handlePrompt.trim()
  const triggerExpression = form.value.triggerExpression.trim()
  saving.value = true
  try {
    await schedule.saveTask({
      id: form.value.id || undefined,
      name,
      handlePrompt,
      handleProjectId: form.value.handleProjectId,
      handleAgentId: form.value.handleAgentId,
      handleProviderId: form.value.handleProviderId,
      handleModelId: form.value.handleModelId,
      handleReasoningLevel: form.value.handleReasoningLevel,
      handlePermissionMode: form.value.handlePermissionMode,
      triggerExpression,
      handleSessionMode: form.value.handleSessionMode,
      handleSessionBlockPolicy: form.value.handleSessionBlockPolicy,
      triggerExpiredPolicy: form.value.triggerExpiredPolicy,
      handleTimeoutMinutes: form.value.handleTimeoutMinutes,
      triggerEnabled: form.value.triggerEnabled
    })
    ElMessage.success(t('schedule.saved'))
    visible.value = false
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="title"
    size="600px"
    class="schedule-drawer"
    append-to-body
    destroy-on-close
  >
    <div class="schedule-form">
      <section class="form-section">
        <el-form label-position="top">
          <el-form-item :label="t('schedule.fields.name')" required>
            <el-input
              v-model="form.name"
              clearable
              :placeholder="t('schedule.fields.namePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('schedule.fields.prompt')" required>
            <el-input
              v-model="form.handlePrompt"
              type="textarea"
              :rows="4"
              :placeholder="t('schedule.fields.promptPlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('schedule.fields.schedule')" required>
            <ScheduleRuleEditor v-model="form.triggerExpression" />
          </el-form-item>
          <div class="form-grid">
            <el-form-item :label="t('schedule.sessionMode.label')">
              <el-radio-group v-model="form.handleSessionMode" class="form-radio-group">
                <el-radio-button value="new">{{ t('schedule.sessionMode.new') }}</el-radio-button>
                <el-radio-button value="reuse">{{ t('schedule.sessionMode.reuse') }}</el-radio-button>
              </el-radio-group>
              <div class="form-tip">{{ t('schedule.sessionMode.reuseTip') }}</div>
            </el-form-item>
            <el-form-item
              v-if="form.handleSessionMode === 'reuse'"
              :label="t('schedule.sessionBlockPolicy.label')"
            >
              <el-radio-group v-model="form.handleSessionBlockPolicy" class="form-radio-group">
                <el-radio-button value="skip">
                  {{ t('schedule.sessionBlockPolicy.skip') }}
                </el-radio-button>
                <el-radio-button value="force">
                  {{ t('schedule.sessionBlockPolicy.force') }}
                </el-radio-button>
              </el-radio-group>
              <div class="form-tip">
                {{ t(`schedule.sessionBlockPolicy.${form.handleSessionBlockPolicy}Tip`) }}
              </div>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.timeout')" class="form-item-left">
              <div class="timeout-row">
                <el-radio-group v-model="timeoutMode" class="form-radio-group">
                  <el-radio-button value="none">
                    {{ t('schedule.fields.timeoutNone') }}
                  </el-radio-button>
                  <el-radio-button value="custom">
                    {{ t('schedule.fields.timeoutCustom') }}
                  </el-radio-button>
                </el-radio-group>
                <template v-if="timeoutMode === 'custom'">
                  <el-input-number
                    v-model="form.handleTimeoutMinutes"
                    :min="1"
                    :step="1"
                    controls-position="right"
                    class="timeout-input"
                  />
                </template>
              </div>
              <div class="form-tip">{{ t('schedule.fields.timeoutTip') }}</div>
            </el-form-item>
            <el-form-item :label="t('schedule.expiredPolicy.label')">
              <el-radio-group v-model="form.triggerExpiredPolicy" class="form-radio-group">
                <el-radio-button value="ignore">
                  {{ t('schedule.expiredPolicy.ignore') }}
                </el-radio-button>
                <el-radio-button value="runOnce">
                  {{ t('schedule.expiredPolicy.runOnce') }}
                </el-radio-button>
              </el-radio-group>
              <div class="form-tip">
                {{ t(`schedule.expiredPolicy.${form.triggerExpiredPolicy}Tip`) }}
              </div>
            </el-form-item>
          </div>
        </el-form>
      </section>

      <section class="form-section">
        <div class="section-title">{{ t('schedule.section.session') }}</div>
        <el-form label-position="top">
          <div class="form-grid">
            <el-form-item :label="t('schedule.fields.project')" required>
              <el-select v-model="form.handleProjectId" style="width: 100%">
                <el-option
                  v-for="item in project.projects"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.agent')" required>
              <el-select v-model="form.handleAgentId" style="width: 100%">
                <el-option
                  v-for="item in agent.agents"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.permission')">
              <el-select v-model="form.handlePermissionMode" style="width: 100%">
                <el-option
                  v-for="item in permissionOptions"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
              <div class="form-tip">{{ t('schedule.fields.permissionTip') }}</div>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.humanMode')">
              <el-input :model-value="t('chat.humanModeOff')" disabled />
              <div class="form-tip">{{ t('schedule.fields.humanModeFixedOff') }}</div>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.provider')">
              <el-select v-model="form.handleProviderId" style="width: 100%" @change="onProviderChange">
                <el-option
                  v-for="item in provider.sessionProviders"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.model')" required>
              <el-select v-model="form.handleModelId" style="width: 100%">
                <el-option
                  v-for="item in sessionModels"
                  :key="item.id"
                  :label="item.id"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item v-if="reasoningVisible" :label="t('schedule.fields.reasoning')">
              <el-select v-model="form.handleReasoningLevel" style="width: 100%">
                <el-option
                  v-for="item in reasoningOptions"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
          </div>
          <div class="switch-row">
            <el-switch v-model="form.triggerEnabled" />
            <span class="switch-label">{{ t('schedule.fields.enabled') }}</span>
          </div>
        </el-form>
      </section>
    </div>

    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="onSave">
        {{ t('common.save') }}
      </el-button>
    </template>
  </el-drawer>
</template>

<style scoped lang="scss">
.schedule-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 12px;
  font-size: var(--desk-font-base);
  --el-font-size-base: var(--desk-font-base);
}

:global(.schedule-drawer .el-drawer__body) {
  overflow-x: hidden;
  padding-top: 12px;
}

:global(.schedule-drawer .el-drawer__header) {
  margin-bottom: 8px;
  padding-bottom: 0;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.section-title {
  margin-bottom: 8px;
  font-size: var(--desk-font-sm);
  font-weight: 600;
  color: var(--desk-text);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.form-tip {
  margin-top: 6px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  line-height: 1.5;
}

/* 单选框占满整行，保证提示文案换行显示在按钮下方 */
.form-radio-group {
  width: 100%;
}

/* 固定左列起始：会话阻塞策略隐藏时，任务超时仍留在左列、过期策略在右列 */
.form-item-left {
  grid-column: 1;
}

/* 超时配置：模式、分钟数与单位同一行，列宽不足时自动换行 */
.timeout-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: 100%;
}

/* 超时模式按内容宽度排布，与同行的分钟输入框保持一行 */
.timeout-row .form-radio-group {
  width: auto;
  flex: none;
}

/* 压缩按钮内边距，避免「分钟」单位被挤到下一行 */
.timeout-row :deep(.el-radio-button__inner) {
  padding-left: 8px;
  padding-right: 8px;
  white-space: nowrap;
}

.timeout-input {
  width: 120px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  padding-top: 4px;
}

.switch-label {
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
  cursor: pointer;
}
</style>
