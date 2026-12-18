<script setup lang="ts">
/*
 * Bot 配置页：基础设置、长期记忆、会话模型、运行参数与项目绑定。
 *   - 版式对齐「调度配置」：左对齐、单列、区块标题 + 说明；
 *   - 记忆预览只读，点击编辑弹框修改；
 *   - 模型只展示会话模型。
 * @author xuxueli 2026-12-13
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import { MarkdownBlock, PageHeading } from '@modules/common/renderer/components'
import { useDocumentVisible } from '@modules/common/renderer/composables/useDocumentVisible'
import { formatDateTime, formatDateTimeSeconds } from '@modules/common/renderer/utils/format'
import {
  isReasoningModel,
  isSessionModel,
  REASONING_LEVELS,
  type ReasoningLevel
} from '@modules/common/shared/model'
import { REASONING_LABEL_KEYS } from '@modules/common/renderer/utils/sessionOptions'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { STATUS_LABEL_KEYS, useChatStore } from '@modules/chat/renderer'
import type { ProviderDTO } from '@modules/settings/provider/shared'
import type { BotProjectBinding, BotSaveInput } from '../../../shared'
import { useBotStore } from '../../store'

/* 绑定表单：项目 / Agent 允许未选择，避免默认 0 被 Select 当成有效值 */
interface BindingForm {
  projectId?: number
  agentId?: number
  providerId: number
  modelId: string
  reasoningLevel: ReasoningLevel
  resourcePermission: ResourcePermission
}

const router = useRouter()
const store = useBotStore()
const projectStore = useProjectStore()
const agentStore = useAgentStore()
const chatStore = useChatStore()
const providers = ref<ProviderDTO[]>([])
const saving = ref(false)
const creatingProjectId = ref(0)
const memoryVisible = ref(false)
const memoryMode = ref<'view' | 'edit'>('view')
const memoryDraft = ref('')

/* 巡检状态刷新间隔：仅用于展示上次 / 下次巡检时间 */
const STATUS_REFRESH_INTERVAL = 5_000
/* 页面不可见时暂停刷新，避免后台无意义轮询 */
const documentVisible = useDocumentVisible()
let statusTimer: ReturnType<typeof setInterval> | null = null

function stopStatusTimer(): void {
  if (statusTimer !== null) {
    clearInterval(statusTimer)
    statusTimer = null
  }
}

function startStatusTimer(): void {
  stopStatusTimer()
  statusTimer = setInterval(() => {
    if (documentVisible.value) {
      void store.loadInspectionStatus().catch(() => undefined)
    }
  }, STATUS_REFRESH_INTERVAL)
}

/* 巡检时间展示：未执行 / 未安排时回退占位文案 */
function inspectionTime(iso: string, emptyKey: string): string {
  return iso ? formatDateTimeSeconds(iso) : t(emptyKey)
}

const form = reactive({
  name: '',
  instruction: '',
  memory: '',
  memoryMinIntervalMinutes: 5,
  memoryMessageThreshold: 20,
  inspectionIntervalSeconds: 10,
  providerId: undefined as number | undefined,
  modelId: '',
  reasoningLevel: 'default' as ReasoningLevel,
  enabled: true,
  projectBindings: [] as BindingForm[]
})

/* 供应商过滤：只保留启用且包含会话模型的供应商 */
const sessionProviders = computed(() =>
  providers.value.filter(
    (item) => item.enabled && item.models.some((model) => isSessionModel(model))
  )
)

function sessionModelsOf(providerId: number) {
  if (!providerId) {
    return []
  }
  return (providers.value.find((item) => item.id === providerId)?.models ?? []).filter(
    (model) => isSessionModel(model)
  )
}

const botModels = computed(() => sessionModelsOf(form.providerId ?? 0))
const selectedModel = computed(
  () =>
    providers.value
      .find((item) => item.id === form.providerId)
      ?.models.find((model) => model.id === form.modelId) ?? null
)
const showReasoning = computed(
  () => Boolean(selectedModel.value && isReasoningModel(selectedModel.value))
)

/* 项目绑定的有效模型：绑定预设 → Bot 默认 */
function bindingModel(binding: BindingForm) {
  const providerId = binding.providerId || form.providerId
  const modelId = binding.modelId || (binding.providerId ? '' : form.modelId)
  if (!providerId || !modelId) {
    return null
  }
  return providers.value.find((item) => item.id === providerId)?.models.find((model) => model.id === modelId) ?? null
}

function showBindingReasoning(binding: BindingForm): boolean {
  const model = bindingModel(binding)
  return Boolean(model && isReasoningModel(model))
}

function fill(): void {
  const bot = store.bot
  if (!bot) {
    return
  }
  form.name = bot.name
  form.instruction = bot.instruction
  form.memory = bot.memory
  form.memoryMinIntervalMinutes = bot.memoryConfig.minIntervalMinutes
  form.memoryMessageThreshold = bot.memoryConfig.messageThreshold
  form.inspectionIntervalSeconds = bot.inspectionIntervalSeconds
  form.providerId = bot.providerId || undefined
  form.modelId = bot.modelId
  form.reasoningLevel = bot.reasoningLevel
  form.enabled = bot.enabled
  form.projectBindings = bot.projectBindings.map((item) => ({ ...item }))
}

watch(() => store.bot, fill, { deep: false })

function addBinding(): void {
  form.projectBindings.push({
    providerId: 0,
    modelId: '',
    reasoningLevel: 'default',
    resourcePermission: 'workspace-write'
  })
}

function removeBinding(index: number): void {
  form.projectBindings.splice(index, 1)
}

function onBotProviderChange(): void {
  form.modelId = ''
}

function onBindingProviderChange(binding: BindingForm): void {
  binding.modelId = ''
}

function openMemory(mode: 'view' | 'edit'): void {
  memoryMode.value = mode
  memoryDraft.value = form.memory
  memoryVisible.value = true
}

function confirmMemory(): void {
  form.memory = memoryDraft.value
  memoryVisible.value = false
}

function restore(): void {
  fill()
  ElMessage.info(t('bot.config.restored'))
}

/* 某绑定项目下的会话（最近更新优先） */
function sessionsOf(projectId?: number) {
  if (!projectId) {
    return []
  }
  return chatStore.sessions
    .filter((item) => item.projectId === projectId)
    .sort((a, b) => b.updateTime.localeCompare(a.updateTime))
}

/* 在绑定项目下新建会话并进入对话页 */
async function onCreateSession(binding: BindingForm): Promise<void> {
  if (!binding.projectId) {
    return
  }
  if (!store.bot?.projectBindings.some((item) => item.projectId === binding.projectId)) {
    ElMessage.warning(t('bot.config.saveBeforeSession'))
    return
  }
  creatingProjectId.value = binding.projectId
  try {
    const result = await api.bot.createSession(binding.projectId)
    await chatStore.reloadSessions()
    await chatStore.selectSession(result.sessionId)
    await router.push('/')
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    creatingProjectId.value = 0
  }
}

/* 打开项目下已有会话并进入对话页 */
async function onOpenSession(sessionId: number): Promise<void> {
  await chatStore.selectSession(sessionId)
  await router.push('/')
}

/* 清空 Bot 会话：只删对话消息，不影响任务与长期记忆 */
async function clearChat(): Promise<void> {
  try {
    await ElMessageBox.confirm(t('bot.config.clearChatConfirm'), t('bot.config.clearChat'), {
      type: 'warning',
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel')
    })
  } catch {
    return
  }
  try {
    await store.clearMessages()
    ElMessage.success(t('bot.config.clearChatDone'))
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function save(): Promise<void> {
  if (form.enabled) {
    if (!form.providerId) {
      ElMessage.warning(t('bot.config.providerRequired'))
      return
    }
    if (!form.modelId) {
      ElMessage.warning(t('bot.config.modelRequired'))
      return
    }
    if (form.projectBindings.length === 0) {
      ElMessage.warning(t('bot.config.projectRequired'))
      return
    }
  }
  if (form.projectBindings.some((item) => !item.projectId || !item.agentId)) {
    ElMessage.warning(t('bot.config.required'))
    return
  }
  const bindings: BotProjectBinding[] = form.projectBindings.map((item) => ({
    projectId: item.projectId as number,
    agentId: item.agentId as number,
    providerId: item.providerId,
    modelId: item.modelId,
    reasoningLevel: item.reasoningLevel,
    resourcePermission: item.resourcePermission
  }))
  const input: BotSaveInput = {
    name: form.name,
    instruction: form.instruction,
    memory: form.memory,
    memoryConfig: {
      minIntervalMinutes: form.memoryMinIntervalMinutes,
      messageThreshold: form.memoryMessageThreshold
    },
    inspectionIntervalSeconds: form.inspectionIntervalSeconds,
    providerId: form.providerId ?? 0,
    modelId: form.modelId,
    reasoningLevel: form.reasoningLevel,
    projectBindings: bindings,
    enabled: form.enabled
  }
  saving.value = true
  try {
    await store.save(input)
    ElMessage.success(t('bot.config.saved'))
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    saving.value = false
  }
}

function permissionLabel(value: string): string {
  return t(`bot.permission.${value}`)
}

onMounted(async () => {
  try {
    await Promise.all([
      store.loadBot(),
      store.loadInspectionStatus().catch(() => undefined),
      api.provider.list().then((list) => {
        providers.value = list
      }),
      projectStore.loadProjects(),
      agentStore.loadAgents(),
      chatStore.loadSessions()
    ])
    fill()
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
})

/* 页面可见时立即刷新巡检状态并开始轮询；隐藏时停止 */
watch(
  documentVisible,
  (visible) => {
    if (visible) {
      void store.loadInspectionStatus().catch(() => undefined)
      startStatusTimer()
    } else {
      stopStatusTimer()
    }
  },
  { immediate: true }
)

onBeforeUnmount(stopStatusTimer)
</script>

<template>
  <div class="bot-config">
    <PageHeading :title="t('bot.config.title')" :description="t('bot.config.description')" />

    <el-scrollbar class="bot-body">
      <div class="settings-inner">
        <section class="settings-section">
          <div class="settings-block-title">{{ t('bot.config.basic') }}</div>
          <div class="grid-2">
            <div class="field">
              <span class="field-label">{{ t('bot.config.name') }}</span>
              <el-input v-model="form.name" maxlength="40" />
            </div>
            <div class="field">
              <span class="field-label">{{ t('bot.config.enabled') }}</span>
              <div class="switch-line"><el-switch v-model="form.enabled" /></div>
            </div>
          </div>
          <div class="field">
            <span class="field-label">{{ t('bot.config.instruction') }}</span>
            <el-input
              v-model="form.instruction"
              type="textarea"
              :rows="3"
              resize="vertical"
              :placeholder="t('bot.config.instructionPlaceholder')"
            />
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-block-title">{{ t('bot.config.model') }}</div>
          <div :class="showReasoning ? 'grid-3' : 'grid-2'">
            <div class="field">
              <span class="field-label">{{ t('bot.config.provider') }}</span>
              <el-select
                v-model="form.providerId"
                :placeholder="t('bot.config.chooseProvider')"
                @change="onBotProviderChange"
              >
                <el-option
                  v-for="provider in sessionProviders"
                  :key="provider.id"
                  :label="provider.name"
                  :value="provider.id"
                />
              </el-select>
            </div>
            <div class="field">
              <span class="field-label">{{ t('bot.config.modelId') }}</span>
              <el-select v-model="form.modelId" :placeholder="t('bot.config.chooseModel')">
                <el-option
                  v-for="model in botModels"
                  :key="model.id"
                  :label="model.id"
                  :value="model.id"
                />
              </el-select>
            </div>
            <div v-if="showReasoning" class="field">
              <span class="field-label">{{ t('bot.config.reasoning') }}</span>
              <el-select v-model="form.reasoningLevel">
                <el-option
                  v-for="level in REASONING_LEVELS"
                  :key="level"
                  :label="t(REASONING_LABEL_KEYS[level])"
                  :value="level"
                />
              </el-select>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <div class="section-head">
            <div>
              <div class="settings-block-title">{{ t('bot.config.projectBindings') }}</div>
            </div>
            <el-button plain size="small" @click="addBinding">
              {{ t('bot.config.addBinding') }}
            </el-button>
          </div>

          <div v-if="form.projectBindings.length === 0" class="binding-empty">
            {{ t('bot.config.bindingEmpty') }}
          </div>

          <div
            v-for="(binding, index) in form.projectBindings"
            :key="index"
            class="binding"
          >
            <div class="binding-head">
              <span class="binding-title">#{{ index + 1 }}</span>
              <el-button link type="danger" size="small" @click="removeBinding(index)">
                {{ t('bot.config.removeBinding') }}
              </el-button>
            </div>
            <div class="grid-3">
              <div class="field">
                <span class="field-label">{{ t('bot.config.project') }}</span>
                <el-select v-model="binding.projectId" :placeholder="t('bot.config.chooseProject')">
                  <el-option
                    v-for="project in projectStore.projects"
                    :key="project.id"
                    :label="project.name"
                    :value="project.id"
                  />
                </el-select>
              </div>
              <div class="field">
                <span class="field-label">{{ t('bot.config.agent') }}</span>
                <el-select v-model="binding.agentId" :placeholder="t('bot.config.chooseAgent')">
                  <el-option
                    v-for="agent in agentStore.agents"
                    :key="agent.id"
                    :label="agent.name"
                    :value="agent.id"
                  />
                </el-select>
              </div>
              <div class="field">
                <span class="field-label">{{ t('bot.config.permission') }}</span>
                <el-select v-model="binding.resourcePermission">
                  <el-option
                    v-for="permission in ['read-only', 'workspace-write', 'full-access']"
                    :key="permission"
                    :label="permissionLabel(permission)"
                    :value="permission"
                  />
                </el-select>
              </div>
            </div>
            <div :class="showBindingReasoning(binding) ? 'grid-3' : 'grid-2'">
              <div class="field">
                <span class="field-label">{{ t('bot.config.provider') }}</span>
                <el-select
                  v-model="binding.providerId"
                  @change="onBindingProviderChange(binding)"
                >
                  <el-option :label="t('bot.config.followDefault')" :value="0" />
                  <el-option
                    v-for="provider in sessionProviders"
                    :key="provider.id"
                    :label="provider.name"
                    :value="provider.id"
                  />
                </el-select>
              </div>
              <div class="field">
                <span class="field-label">{{ t('bot.config.modelId') }}</span>
                <el-select
                  v-model="binding.modelId"
                  :placeholder="t('bot.config.followDefault')"
                >
                  <el-option :label="t('bot.config.followDefault')" value="" />
                  <el-option
                    v-for="model in sessionModelsOf(binding.providerId || form.providerId || 0)"
                    :key="model.id"
                    :label="model.id"
                    :value="model.id"
                  />
                </el-select>
              </div>
              <div v-if="showBindingReasoning(binding)" class="field">
                <span class="field-label">{{ t('bot.config.reasoning') }}</span>
                <el-select v-model="binding.reasoningLevel">
                  <el-option
                    v-for="level in REASONING_LEVELS"
                    :key="level"
                    :label="t(REASONING_LABEL_KEYS[level])"
                    :value="level"
                  />
                </el-select>
              </div>
            </div>
            <div class="binding-sessions">
              <div class="binding-sessions-head">
                <span class="field-label">{{ t('bot.config.projectSessions') }}</span>
                <el-button
                  plain
                  size="small"
                  :loading="creatingProjectId === binding.projectId"
                  :disabled="!binding.projectId"
                  @click="onCreateSession(binding)"
                >
                  {{ t('bot.config.newSession') }}
                </el-button>
              </div>
              <div v-if="sessionsOf(binding.projectId).length === 0" class="binding-sessions-empty">
                {{ t('bot.config.noProjectSessions') }}
              </div>
              <div v-else class="binding-session-list">
                <button
                  v-for="session in sessionsOf(binding.projectId)"
                  :key="session.id"
                  type="button"
                  class="binding-session"
                  @click="onOpenSession(session.id)"
                >
                  <span class="binding-session-title">
                    {{ session.title || t('chat.newChat') }}
                  </span>
                  <span class="binding-session-meta">
                    {{ t(STATUS_LABEL_KEYS[session.status]) }} ·
                    {{ formatDateTime(session.updateTime) }}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-block-title">{{ t('bot.config.runtime') }}</div>
          <div class="inspection-layout">
            <label class="field inspection-field">
              <span class="field-label">{{ t('bot.config.inspectionInterval') }}</span>
              <el-input-number v-model="form.inspectionIntervalSeconds" :min="5" :max="600" />
            </label>
            <div class="field inspection-times">
              <span class="field-label">{{ t('bot.config.inspectionTimes') }}</span>
              <span>
                {{
                  t('bot.config.inspectionLastRun', [
                    inspectionTime(
                      store.inspectionStatus.lastRunAt,
                      'bot.config.inspectionNeverRun'
                    )
                  ])
                }}
              </span>
              <span>
                {{
                  t('bot.config.inspectionNextRun', [
                    inspectionTime(
                      store.inspectionStatus.nextRunAt,
                      'bot.config.inspectionNotScheduled'
                    )
                  ])
                }}
              </span>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-block-title">{{ t('bot.config.memory') }}</div>
          <div class="memory-grid">
            <label class="field">
              <span class="field-label">{{ t('bot.config.memoryInterval') }}</span>
              <el-input-number v-model="form.memoryMinIntervalMinutes" :min="1" :max="1440" />
            </label>
            <label class="field">
              <span class="field-label">{{ t('bot.config.memoryThreshold') }}</span>
              <el-input-number v-model="form.memoryMessageThreshold" :min="1" :max="200" />
            </label>
            <div class="field memory-actions-field">
              <span class="field-label">{{ t('bot.config.actions') }}</span>
              <div class="memory-actions">
                <el-button plain size="small" @click="openMemory('view')">
                  <el-icon><View /></el-icon>{{ t('bot.config.viewMemory') }}
                </el-button>
                <el-button plain size="small" @click="openMemory('edit')">
                  <el-icon><EditPen /></el-icon>{{ t('bot.config.edit') }}
                </el-button>
              </div>
            </div>
          </div>
        </section>

        <div class="actions">
          <el-button type="primary" :loading="saving" @click="save">
            {{ t('bot.config.save') }}
          </el-button>
          <el-button @click="restore">{{ t('bot.config.restore') }}</el-button>
          <el-button class="clear-chat" type="danger" plain @click="clearChat">
            {{ t('bot.config.clearChat') }}
          </el-button>
        </div>
      </div>
    </el-scrollbar>

    <el-dialog
      v-model="memoryVisible"
      :title="memoryMode === 'edit' ? t('bot.config.editMemory') : t('bot.config.viewMemory')"
      width="860px"
      append-to-body
    >
      <template v-if="memoryMode === 'view'">
        <MarkdownBlock v-if="form.memory.trim()" :content="form.memory" />
        <div v-else class="memory-empty">{{ t('bot.config.memoryEmpty') }}</div>
      </template>
      <template v-else>
        <div class="memory-dialog-tip">{{ t('bot.config.memoryDialogTip') }}</div>
        <el-input
          v-model="memoryDraft"
          class="memory-editor"
          type="textarea"
          :rows="12"
          resize="vertical"
          :placeholder="t('bot.config.memoryPlaceholder')"
        />
      </template>
      <template #footer>
        <el-button @click="memoryVisible = false">
          {{ memoryMode === 'edit' ? t('common.cancel') : t('common.close') }}
        </el-button>
        <el-button v-if="memoryMode === 'edit'" type="primary" @click="confirmMemory">
          {{ t('common.confirm') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
@use '@modules/common/renderer/styles/settingsBlock.scss';

.bot-config {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--desk-surface-content);
  font-size: var(--desk-font-base);
}

.bot-body {
  flex: 1;
  min-height: 0;
}

.settings-inner {
  box-sizing: border-box;
  width: 100%;
  max-width: 760px;
  padding: 16px 28px 40px;
}

.settings-section {
  margin-top: 30px;
}

.settings-section:first-child {
  margin-top: 0;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}

.field-label {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
}

.grid-2,
.grid-3 {
  display: grid;
  gap: 12px;
}

.grid-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.grid-2 .field,
.grid-3 .field {
  margin-top: 12px;
}

/* 运行参数：巡检间隔与上次 / 下次巡检时间同行展示 */
.inspection-layout {
  display: grid;
  grid-template-columns: minmax(200px, 1fr) minmax(0, 2fr);
  gap: 16px;
  align-items: start;
}

.inspection-times {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 0;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.inspection-field {
  margin-top: 0;
}

.inspection-field :deep(.el-input-number) {
  width: 100%;
}

.switch-line {
  display: flex;
  align-items: center;
  min-height: 32px;
}

.grid-2 :deep(.el-select),
.grid-3 :deep(.el-select),
.grid-3 :deep(.el-input-number) {
  width: 100%;
}

.memory-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.memory-grid :deep(.el-input-number) {
  width: 100%;
}

.memory-actions-field {
  align-items: center;
}

.memory-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.memory-actions :deep(.el-button) {
  min-width: 76px;
}

.memory-actions :deep(.el-icon) {
  margin-right: 2px;
}

.memory-empty {
  padding: 22px 12px;
  border: 1px dashed var(--desk-border);
  border-radius: var(--desk-radius-md);
  text-align: center;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.binding {
  margin-top: 12px;
  padding: 10px 12px 4px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.binding-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.binding-title {
  font-size: var(--desk-font-xs);
  font-weight: 600;
  color: var(--desk-text-secondary);
}

.binding-empty {
  margin-top: 12px;
  padding: 22px 12px;
  border: 1px dashed var(--desk-border);
  border-radius: var(--desk-radius-md);
  text-align: center;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.binding-sessions {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px dashed var(--desk-border);
}

.binding-sessions-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.binding-sessions-empty {
  margin-top: 8px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.binding-session-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 180px;
  margin-top: 8px;
  overflow-y: auto;
}

.binding-session {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: var(--desk-radius-sm);
  background: transparent;
  color: var(--desk-text-primary);
  font-size: var(--desk-font-xs);
  text-align: left;
  cursor: pointer;
  transition: background var(--desk-motion-fast) ease;
}

.binding-session:hover {
  background: var(--desk-primary-soft);
}

.binding-session-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.binding-session-meta {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 32px;
}

.actions .clear-chat {
  margin-left: auto;
}

.memory-dialog-tip {
  margin-bottom: 10px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

/* 记忆正文默认行高偏紧，编辑时放宽便于阅读 */
.memory-editor :deep(.el-textarea__inner) {
  line-height: 1.8;
}
</style>
