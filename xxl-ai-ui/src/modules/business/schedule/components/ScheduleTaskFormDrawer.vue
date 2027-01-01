<!--
  定时任务编辑抽屉（管理端 / 用户端共用，用户端隐藏 Agent 与访客字段）
  @author xxl-ai 2026-01-01
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { useAgentOptions } from '@/modules/business/agent/composables/useAgentOptions'
import { publicScheduleApi, scheduleApi } from '../api'
import ScheduleRuleEditor from './ScheduleRuleEditor.vue'
import {
  SCHEDULE_DEFAULT_EXPRESSION,
  SCHEDULE_MIN_GAP_SECONDS,
  minimumScheduleGapSeconds,
  nextRunTimes,
  normalizeScheduleExpression
} from '../utils/rule'
import type { ScheduledTask, ScheduledTaskForm } from '../types'
import type { FormInstance, FormRules } from 'element-plus'

const visible = defineModel<boolean>('visible', { default: false })
const props = withDefaults(
  defineProps<{
    draft: ScheduledTask | null
    mode?: 'admin' | 'public'
    uuid?: string
    visitorId?: string
  }>(),
  { mode: 'admin', uuid: '', visitorId: '' }
)
const emit = defineEmits<{ saved: [] }>()

// ---------------------- 响应式数据 ----------------------

const { agentOptions, loadAgentOptions } = useAgentOptions()
const formRef = ref<FormInstance>()
const saving = ref(false)

/* 移动端断点：抽屉铺满视口，避免 720px 固定在手机端超出屏幕无法操作 */
const mobileMedia = window.matchMedia('(max-width: 768px)')
const isMobile = ref(mobileMedia.matches)
const drawerSize = computed(() => (isMobile.value ? '100%' : '720px'))

function handleViewportChange(event: MediaQueryListEvent): void {
  isMobile.value = event.matches
}

onMounted(() => {
  mobileMedia.addEventListener('change', handleViewportChange)
})

onBeforeUnmount(() => {
  mobileMedia.removeEventListener('change', handleViewportChange)
})

const FORM_DEFAULTS: ScheduledTaskForm = {
  id: undefined,
  visitorId: '',
  name: '',
  handlePrompt: '',
  agentId: undefined,
  triggerExpression: SCHEDULE_DEFAULT_EXPRESSION,
  handleSessionMode: 'reuse',
  handleSessionBlockPolicy: 'skip',
  triggerExpiredPolicy: 'ignore',
  handleTimeoutMinutes: 0,
  triggerEnabled: true
}

const form = ref<ScheduledTaskForm>({ ...FORM_DEFAULTS })
const timeoutCustom = computed({
  get: () => form.value.handleTimeoutMinutes > 0,
  set: (value: boolean) => {
    form.value.handleTimeoutMinutes = value ? form.value.handleTimeoutMinutes || 30 : 0
  }
})
const title = computed(() =>
  form.value.id ? t('business.schedule.editTitle') : t('business.schedule.new')
)
const isAdmin = computed(() => props.mode === 'admin')

const rules = computed<FormRules>(() => ({
  name: [{ required: true, whitespace: true, message: t('business.schedule.nameRequired'), trigger: 'blur' }],
  handlePrompt: [{ required: true, whitespace: true, message: t('business.schedule.promptRequired'), trigger: 'blur' }],
  agentId: isAdmin.value
    ? [{ required: true, message: t('business.schedule.agentRequired'), trigger: 'change' }]
    : [],
  visitorId: isAdmin.value
    ? [{ required: true, whitespace: true, message: t('business.schedule.visitorRequired'), trigger: 'blur' }]
    : [],
  triggerExpression: [
    {
      validator: (_rule: unknown, value: string, callback: (error?: string | Error) => void) => {
        const normalized = normalizeScheduleExpression(value)
        if (!normalized) {
          callback(new Error(t('business.schedule.ruleInvalid')))
          return
        }
        if (nextRunTimes(normalized, 1).length === 0) {
          callback(new Error(t('business.schedule.ruleNoFuture')))
          return
        }
        if (minimumScheduleGapSeconds(normalized) < SCHEDULE_MIN_GAP_SECONDS) {
          callback(new Error(t('business.schedule.intervalTooShort')))
          return
        }
        callback()
      },
      trigger: 'change'
    }
  ]
}))

// ---------------------- 表单操作 ----------------------

function resetForm(): void {
  const draft = props.draft
  form.value = {
    ...FORM_DEFAULTS,
    id: draft?.id,
    visitorId: draft?.visitorId ?? props.visitorId ?? '',
    name: draft?.name ?? '',
    handlePrompt: draft?.handlePrompt ?? '',
    agentId: draft?.agentId ?? (agentOptions.value[0]?.id || undefined),
    triggerExpression: draft?.triggerExpression ?? SCHEDULE_DEFAULT_EXPRESSION,
    handleSessionMode: draft?.handleSessionMode ?? 'reuse',
    handleSessionBlockPolicy: draft?.handleSessionBlockPolicy ?? 'skip',
    triggerExpiredPolicy: draft?.triggerExpiredPolicy ?? 'ignore',
    handleTimeoutMinutes: draft?.handleTimeoutMinutes ?? 0,
    triggerEnabled: draft ? draft.triggerEnabled === 1 : true
  }
}

watch(visible, (value) => {
  if (value) {
    if (isAdmin.value) {
      loadAgentOptions()
    }
    resetForm()
  }
})

/* 校验表单并提交保存：管理端提交归属字段，用户端仅提交任务配置 */
async function onSave(): Promise<void> {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  saving.value = true
  try {
    const payload = {
      id: form.value.id,
      name: form.value.name.trim(),
      handlePrompt: form.value.handlePrompt.trim(),
      triggerExpression: form.value.triggerExpression.trim(),
      handleSessionMode: form.value.handleSessionMode,
      handleSessionBlockPolicy: form.value.handleSessionMode === 'new' ? 'skip' : form.value.handleSessionBlockPolicy,
      triggerExpiredPolicy: form.value.triggerExpiredPolicy,
      handleTimeoutMinutes: form.value.handleTimeoutMinutes,
      triggerEnabled: form.value.triggerEnabled
    }
    if (isAdmin.value) {
      const adminPayload: ScheduledTaskForm = {
        ...payload,
        agentId: form.value.agentId,
        visitorId: form.value.visitorId?.trim()
      }
      await (form.value.id ? scheduleApi.update(adminPayload) : scheduleApi.insert(adminPayload))
    } else {
      const publicPayload = {
        ...payload,
        uuid: props.uuid,
        visitorId: props.visitorId
      }
      await (form.value.id
        ? publicScheduleApi.update(publicPayload)
        : publicScheduleApi.insert(publicPayload))
    }
    modal.msgSuccess(t('business.schedule.saved'))
    visible.value = false
    emit('saved')
  } catch {
    // 错误已由请求层提示
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :title="title" :size="drawerSize" append-to-body :close-on-click-modal="false">
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent>
      <el-form-item :label="t('business.schedule.fields.name')" prop="name">
        <el-input v-model="form.name" maxlength="100" :placeholder="t('business.schedule.fields.namePlaceholder')" />
      </el-form-item>
      <el-form-item :label="t('business.schedule.fields.prompt')" prop="handlePrompt">
        <el-input v-model="form.handlePrompt" type="textarea" :rows="4" :placeholder="t('business.schedule.fields.promptPlaceholder')" />
      </el-form-item>
      <el-row v-if="isAdmin" :gutter="16">
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('business.schedule.fields.agent')" prop="agentId">
            <el-select v-model="form.agentId" filterable style="width: 100%" :placeholder="t('common.selectPlaceholder')">
              <el-option v-for="item in agentOptions" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('business.schedule.fields.visitorId')" prop="visitorId">
            <el-input v-model="form.visitorId" maxlength="64" :placeholder="t('business.schedule.fields.visitorPlaceholder')" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item :label="t('business.schedule.fields.schedule')" prop="triggerExpression">
        <ScheduleRuleEditor v-model="form.triggerExpression" />
      </el-form-item>
      <el-row :gutter="16">
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('business.schedule.sessionMode.label')">
            <el-radio-group v-model="form.handleSessionMode" class="form-radio-group">
              <el-radio-button value="reuse">{{ t('business.schedule.sessionMode.reuse') }}</el-radio-button>
              <el-radio-button value="new">{{ t('business.schedule.sessionMode.new') }}</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item v-if="form.handleSessionMode === 'reuse'" :label="t('business.schedule.sessionBlockPolicy.label')">
            <el-radio-group v-model="form.handleSessionBlockPolicy" class="form-radio-group">
              <el-radio-button value="skip">{{ t('business.schedule.sessionBlockPolicy.skip') }}</el-radio-button>
              <el-radio-button value="force">{{ t('business.schedule.sessionBlockPolicy.force') }}</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="16">
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('business.schedule.fields.timeout')">
            <div class="timeout-row">
              <el-switch v-model="timeoutCustom" :active-text="t('business.schedule.fields.timeoutCustom')" :inactive-text="t('business.schedule.fields.timeoutNone')" />
              <el-input-number v-if="timeoutCustom" v-model="form.handleTimeoutMinutes" :min="1" :step="1" controls-position="right" style="width: 120px" />
            </div>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('business.schedule.expiredPolicy.label')">
            <el-radio-group v-model="form.triggerExpiredPolicy" class="form-radio-group">
              <el-radio-button value="ignore">{{ t('business.schedule.expiredPolicy.ignore') }}</el-radio-button>
              <el-radio-button value="runOnce">{{ t('business.schedule.expiredPolicy.runOnce') }}</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item :label="t('business.schedule.fields.enabled')">
        <el-switch v-model="form.triggerEnabled" :active-text="t('business.schedule.status.enabled')" :inactive-text="t('business.schedule.status.disabled')" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">{{ t('modal.cancelButton') }}</el-button>
      <el-button type="primary" :loading="saving" @click="onSave">{{ t('common.save') }}</el-button>
    </template>
  </el-drawer>
</template>

<style scoped lang="scss">
.timeout-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
/* 单选按钮组在窄屏允许换行，避免横向溢出 */
.form-radio-group {
  flex-wrap: wrap;
  row-gap: 6px;
}
</style>
