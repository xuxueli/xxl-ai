/*
 * 定时任务编辑抽屉：任务名称 → 任务指令 → 触发规则 → 模型 → 会话属性 → 高级设置（会话设置方式 / 阻塞策略 / 超时 / 过期策略）。
 *   - 触发规则以只读表达式展示，点击展开配置面板；
 *   - 模型与会话属性均与新建对话同源，默认取应用设置中的新建会话默认值。
 * @author xuxueli 2026-11-15
 */
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useProviderStore } from '@modules/settings/provider/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { useScheduleStore } from '@modules/schedule/renderer'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import ScheduleRuleEditor from '@modules/schedule/renderer/components/ScheduleRuleEditor.vue'
import {
  SCHEDULE_DEFAULT_EXPRESSION,
  SCHEDULE_MIN_GAP_SECONDS,
  minimumScheduleGapSeconds,
  normalizeScheduleExpression,
  nextRunTimes
} from '@modules/schedule/shared'
import {
  DEFAULT_REASONING_LEVEL,
  isReasoningModel,
  type ReasoningLevel
} from '@modules/common/shared/model'
import {
  DEFAULT_RESOURCE_PERMISSION,
  type ResourcePermission
} from '@modules/common/shared/resourcePermission'
import {
  resourcePermissionOptions,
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
  handleResourcePermission: ResourcePermission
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
  handleResourcePermission: DEFAULT_RESOURCE_PERMISSION,
  triggerExpression: SCHEDULE_DEFAULT_EXPRESSION,
  handleSessionMode: 'reuse',
  handleSessionBlockPolicy: 'skip',
  triggerExpiredPolicy: 'ignore',
  handleTimeoutMinutes: 0,
  triggerEnabled: true
})

const saving = ref(false)
const formRef = ref<FormInstance>()

/* 下拉必填校验：0 视为未选择，错误提示展示在控件下方 */
function requiredSelect(message: string) {
  return {
    validator: (_rule: unknown, value: number, callback: (error?: string | Error) => void) => {
      if (value) {
        callback()
        return
      }
      callback(new Error(message))
    },
    trigger: 'change'
  }
}

/* 表单校验：必填项统一走 el-form 规则，与其他表单保持一致的行内红色提示 */
const rules = computed<FormRules>(() => ({
  name: [
    {
      required: true,
      whitespace: true,
      message: t('runtime.error.scheduleNameRequired'),
      trigger: 'blur'
    }
  ],
  handlePrompt: [
    {
      required: true,
      whitespace: true,
      message: t('runtime.error.schedulePromptRequired'),
      trigger: 'blur'
    }
  ],
  triggerExpression: [
    {
      validator: (_rule: unknown, value: string, callback: (error?: string | Error) => void) => {
        const expression = normalizeScheduleExpression(value)
        if (!expression) {
          callback(new Error(t('runtime.error.scheduleRuleInvalid')))
          return
        }
        if (nextRunTimes(expression, 1).length === 0) {
          callback(new Error(t('runtime.error.scheduleRuleNoFuture')))
          return
        }
        if (minimumScheduleGapSeconds(expression) < SCHEDULE_MIN_GAP_SECONDS) {
          callback(new Error(t('runtime.error.scheduleIntervalTooShort')))
          return
        }
        callback()
      },
      trigger: 'change'
    }
  ],
  handleProjectId: [requiredSelect(t('schedule.projectRequired'))],
  handleAgentId: [requiredSelect(t('schedule.agentRequired'))],
  handleProviderId: [requiredSelect(t('schedule.providerRequired'))],
  handleModelId: [
    { required: true, message: t('schedule.modelRequired'), trigger: 'change' }
  ]
}))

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
const resourcePermissionOptionList = resourcePermissionOptions()

/* 可会话的供应商与模型（供应商域统一过滤） */
const sessionModels = computed(
  () =>
    provider.sessionProviders.find((item) => item.id === form.value.handleProviderId)?.models ?? []
)

/* 供应商下拉值：0 视为未选择，展示占位符而不是数字 0 */
const providerSelectValue = computed<number | ''>({
  get: () => form.value.handleProviderId || '',
  set: (value) => {
    form.value.handleProviderId = typeof value === 'number' ? value : 0
  }
})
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
    handleResourcePermission: draft?.handleResourcePermission ?? defaults.resourcePermission,
    triggerExpression: draft?.triggerExpression ?? SCHEDULE_DEFAULT_EXPRESSION,
    handleSessionMode: draft?.handleSessionMode ?? 'reuse',
    handleSessionBlockPolicy: draft?.handleSessionBlockPolicy ?? 'skip',
    triggerExpiredPolicy: draft?.triggerExpiredPolicy ?? 'ignore',
    handleTimeoutMinutes: draft?.handleTimeoutMinutes ?? 0,
    triggerEnabled: draft?.triggerEnabled ?? true
  }
}

/* 切换供应商：同步首个会话模型 */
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
  /* 必填项与规则校验统一交给 el-form，错误提示展示在对应控件下方 */
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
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
      handleResourcePermission: form.value.handleResourcePermission,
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
    size="720px"
    class="schedule-drawer"
    append-to-body
    destroy-on-close
  >
    <div class="schedule-form">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        @submit.prevent
      >
        <section class="form-section">
          <el-form-item :label="t('schedule.fields.name')" prop="name" required>
            <el-input
              v-model="form.name"
              clearable
              :placeholder="t('schedule.fields.namePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('schedule.fields.prompt')" prop="handlePrompt" required>
            <el-input
              v-model="form.handlePrompt"
              type="textarea"
              :rows="4"
              :placeholder="t('schedule.fields.promptPlaceholder')"
            />
          </el-form-item>
          <el-form-item
            :label="t('schedule.fields.schedule')"
            prop="triggerExpression"
            required
          >
            <ScheduleRuleEditor v-model="form.triggerExpression" />
          </el-form-item>
        </section>

        <section class="form-section">
          <div class="section-title">{{ t('schedule.section.model') }}</div>
          <div class="form-grid">
            <el-form-item :label="t('schedule.fields.provider')" prop="handleProviderId" required>
              <el-select v-model="providerSelectValue" style="width: 100%" @change="onProviderChange">
                <el-option
                  v-for="item in provider.sessionProviders"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.model')" prop="handleModelId" required>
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
        </section>

        <section class="form-section">
          <div class="section-title">{{ t('schedule.section.session') }}</div>
          <div class="form-grid">
            <el-form-item
              :label="t('schedule.fields.project')"
              prop="handleProjectId"
              required
            >
              <el-select v-model="form.handleProjectId" style="width: 100%">
                <el-option
                  v-for="item in project.projects"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('schedule.fields.agent')" prop="handleAgentId" required>
              <el-select v-model="form.handleAgentId" style="width: 100%">
                <el-option
                  v-for="item in agent.agents"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item>
              <template #label>
                <span class="field-label">
                  {{ t('schedule.fields.resourcePermission') }}
                  <el-tooltip
                    placement="top"
                    effect="dark"
                    popper-class="schedule-field-tip"
                    :show-after="100"
                  >
                    <template #content>
                      <div class="desk-text-content">
                        {{ t('schedule.fields.resourcePermissionTip') }}
                      </div>
                    </template>
                    <el-icon class="field-tip-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
              </template>
              <el-select v-model="form.handleResourcePermission" style="width: 100%">
                <el-option
                  v-for="item in resourcePermissionOptionList"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
            <el-form-item>
              <template #label>
                <span class="field-label">
                  {{ t('schedule.fields.collaborationMode') }}
                  <el-tooltip
                    placement="top"
                    effect="dark"
                    popper-class="schedule-field-tip"
                    :show-after="100"
                  >
                    <template #content>
                      <div class="desk-text-content">
                        {{ t('schedule.fields.collaborationFixedAutonomous') }}
                      </div>
                    </template>
                    <el-icon class="field-tip-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
              </template>
              <el-input :model-value="t('chat.collaborationAutonomous')" disabled />
            </el-form-item>
          </div>
        </section>

        <section class="form-section">
          <div class="section-title">{{ t('schedule.section.advanced') }}</div>
          <div class="form-grid">
            <el-form-item>
              <template #label>
                <span class="field-label">
                  {{ t('schedule.sessionMode.label') }}
                  <el-tooltip
                    placement="top"
                    effect="dark"
                    popper-class="schedule-field-tip"
                    :show-after="100"
                  >
                    <template #content>
                      <div class="desk-text-content">{{ t('schedule.sessionMode.reuseTip') }}</div>
                    </template>
                    <el-icon class="field-tip-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
              </template>
              <el-radio-group v-model="form.handleSessionMode" class="form-radio-group">
                <el-radio-button value="new">{{ t('schedule.sessionMode.new') }}</el-radio-button>
                <el-radio-button value="reuse">{{ t('schedule.sessionMode.reuse') }}</el-radio-button>
              </el-radio-group>
            </el-form-item>
            <el-form-item v-if="form.handleSessionMode === 'reuse'">
              <template #label>
                <span class="field-label">
                  {{ t('schedule.sessionBlockPolicy.label') }}
                  <el-tooltip
                    placement="top"
                    effect="dark"
                    popper-class="schedule-field-tip"
                    :show-after="100"
                  >
                    <template #content>
                      <div class="desk-text-content">
                        {{ t(`schedule.sessionBlockPolicy.${form.handleSessionBlockPolicy}Tip`) }}
                      </div>
                    </template>
                    <el-icon class="field-tip-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
              </template>
              <el-radio-group v-model="form.handleSessionBlockPolicy" class="form-radio-group">
                <el-radio-button value="skip">
                  {{ t('schedule.sessionBlockPolicy.skip') }}
                </el-radio-button>
                <el-radio-button value="force">
                  {{ t('schedule.sessionBlockPolicy.force') }}
                </el-radio-button>
              </el-radio-group>
            </el-form-item>
            <el-form-item class="form-item-left">
              <template #label>
                <span class="field-label">
                  {{ t('schedule.fields.timeout') }}
                  <el-tooltip
                    placement="top"
                    effect="dark"
                    popper-class="schedule-field-tip"
                    :show-after="100"
                  >
                    <template #content>
                      <div class="desk-text-content">{{ t('schedule.fields.timeoutTip') }}</div>
                    </template>
                    <el-icon class="field-tip-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
              </template>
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
            </el-form-item>
            <el-form-item>
              <template #label>
                <span class="field-label">
                  {{ t('schedule.expiredPolicy.label') }}
                  <el-tooltip
                    placement="top"
                    effect="dark"
                    popper-class="schedule-field-tip"
                    :show-after="100"
                  >
                    <template #content>
                      <div class="desk-text-content">
                        {{ t(`schedule.expiredPolicy.${form.triggerExpiredPolicy}Tip`) }}
                      </div>
                    </template>
                    <el-icon class="field-tip-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
              </template>
              <el-radio-group v-model="form.triggerExpiredPolicy" class="form-radio-group">
                <el-radio-button value="ignore">
                  {{ t('schedule.expiredPolicy.ignore') }}
                </el-radio-button>
                <el-radio-button value="runOnce">
                  {{ t('schedule.expiredPolicy.runOnce') }}
                </el-radio-button>
              </el-radio-group>
            </el-form-item>
          </div>
        </section>
      </el-form>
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
}

:global(.schedule-drawer .el-drawer__body) {
  overflow-x: hidden;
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

/* 字段标题：属性名后跟随提示 icon，悬浮展示说明文案 */
.field-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.field-tip-icon {
  font-size: var(--desk-font-base);
  color: var(--desk-text-tertiary);
  cursor: help;
}

/* 字段提示气泡：复用全局深色提示样式，限宽并允许多行换行 */
:global(.el-popper.is-dark.schedule-field-tip) {
  max-width: 280px;
  padding: 8px 10px;
  white-space: normal;
  line-height: 1.6;
}

/* 单选框占满整行，按钮组等宽排布 */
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
</style>
