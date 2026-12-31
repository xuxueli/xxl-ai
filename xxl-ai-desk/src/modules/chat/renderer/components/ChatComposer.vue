<script setup lang="ts">
/* 输入框：Enter 发送，Shift+Enter 换行；底部选择资源权限与模型，并支持关联项目文件 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useChatStore } from '@modules/chat/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { useProviderStore } from '@modules/settings/provider/renderer'
import { t } from '@modules/common/renderer/i18n'
import { api } from '@modules/common/renderer/api'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { DeskTooltip } from '@modules/common/renderer/components'
import FileCard from '@modules/chat/renderer/components/FileCard.vue'
import SessionStatusBar from '@modules/chat/renderer/components/SessionStatusBar.vue'
import { DEFAULT_RESOURCE_PERMISSION, type ResourcePermission, type WorkspaceFile } from '@modules/chat/shared'
import {
  DEFAULT_REASONING_LEVEL,
  REASONING_LEVELS,
  isReasoningModel,
  type ReasoningLevel
} from '@modules/common/shared/model'
import {
  RESOURCE_PERMISSION_LABEL_KEYS,
  REASONING_LABEL_KEYS
} from '@modules/common/renderer/utils/sessionOptions'

const props = defineProps<{ streaming: boolean; disabled?: boolean }>()
const emit = defineEmits<{
  submit: [text: string, resourcePermission: ResourcePermission, attachments: WorkspaceFile[]]
  stop: []
}>()

/* 输入草稿与待发送附件：由父组件按会话注入，实现会话间隔离与持久化 */
const draft = defineModel<string>('draft', { default: '' })
const attachments = defineModel<WorkspaceFile[]>('attachments', { default: () => [] })

const router = useRouter()
const project = useProjectStore()
const agent = useAgentStore()
const chat = useChatStore()
const settings = useSettingsStore()
const provider = useProviderStore()
const inputRef = ref()
const boxRef = ref<HTMLElement | null>(null)

/* 当前项目：已存在会话锁定归属项目，新建对话取选中项目 */
const activeProject = computed(() => {
  const projectId = chat.currentSession?.projectId || project.currentId
  return project.projects.find((item) => item.id === projectId) ?? null
})

/* 切换项目时丢弃上一轮的关联文件，避免跨项目误带（会话切换由各自会话状态保留） */
watch(
  () => activeProject.value?.id ?? '',
  () => {
    attachments.value = []
  }
)

/* 聚焦输入框：面板激活挂载、或禁用解除（供应商晚于输入框加载）时使用 */
function focusInput(): void {
  if (props.disabled) {
    return
  }
  inputRef.value?.focus()
}

/* 禁用解除后补一次聚焦：输入框挂载时数据可能尚未就绪 */
watch(
  () => props.disabled,
  (disabled) => {
    if (!disabled) {
      focusInput()
    }
  }
)

/* 输入框宽度变化（窗口 / 侧栏 / 工具面板调整）后重算 autosize，避免占位文案换行后高度不更新 */
let resizeObserver: ResizeObserver | null = null
let lastWidth = 0

onMounted(() => {
  /* 面板激活时输入框重新挂载：主动聚焦，避免切换 / 新建会话后按键丢失 */
  focusInput()
  if (!boxRef.value) {
    return
  }
  lastWidth = boxRef.value.clientWidth
  resizeObserver = new ResizeObserver((entries) => {
    const width = entries[0]?.contentRect.width ?? 0
    if (width === lastWidth) {
      return
    }
    lastWidth = width
    inputRef.value?.resizeTextarea?.()
  })
  resizeObserver.observe(boxRef.value)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

/* 编辑历史消息：回填内容并聚焦输入框（供对话页调用） */
function editText(content: string): void {
  draft.value = content
  nextTick(() => inputRef.value?.focus())
}

defineExpose({ editText, focusInput })

/* 已存在会话时锁定为所属项目（项目不可改）；新建对话时可自由选择 */
const locked = computed(() => Boolean(chat.currentId))

/* 新建对话的可用模型：默认配置不可用时回落到首个可用模型 */
const draftTarget = computed(() =>
  provider.resolveSessionTarget(
    settings.settings.sessionDefaults.providerId,
    settings.settings.sessionDefaults.modelId
  )
)

/* 当前模型：已存在会话严格取会话绑定，不做回退；新建对话取可用默认 */
const currentModelId = computed(() =>
  locked.value ? chat.currentSession?.modelId ?? '' : draftTarget.value.modelId
)
const currentModelLabel = computed(() => currentModelId.value || t('settings.selectModel'))

/* 当前供应商：已存在会话严格取会话绑定，不做回退；新建对话取可用默认 */
const currentProviderId = computed(() =>
  locked.value ? chat.currentSession?.providerId ?? 0 : draftTarget.value.providerId
)

/* 当前模型：结合供应商与模型 ID 定位，停用供应商按不可用处理 */
const currentModel = computed(() => {
  const providerItem = provider.providers.find(
    (item) => item.id === currentProviderId.value && item.enabled
  )
  return providerItem?.models.find((item) => item.id === currentModelId.value) ?? null
})

/* 推理等级仅在选中推理标签时展示 */
const showReasoning = computed(() =>
  Boolean(currentModel.value && isReasoningModel(currentModel.value))
)

/* 当前推理等级：已生成对话取会话配置，新建对话取全局记忆 */
const currentReasoningLevel = computed<ReasoningLevel>(() =>
  locked.value
    ? chat.currentSession?.reasoningLevel ?? DEFAULT_REASONING_LEVEL
    : settings.settings.sessionDefaults.reasoningLevel
)

/* 推理等级文案：中英文均展示 Default / Low / High / Max */
const currentReasoningLabel = computed(() => t(REASONING_LABEL_KEYS[currentReasoningLevel.value]))

/* 当前资源权限：已生成对话取会话配置，新建对话取全局记忆（上次选择） */
const currentResourcePermission = computed<ResourcePermission>(() =>
  locked.value
    ? chat.currentSession?.resourcePermission ?? DEFAULT_RESOURCE_PERMISSION
    : settings.settings.sessionDefaults.resourcePermission
)
const currentResourcePermissionLabel = computed(() => t(RESOURCE_PERMISSION_LABEL_KEYS[currentResourcePermission.value]))
/* 完全权限：入口文案与下拉项均用危险色提示 */
const fullAccess = computed(() => currentResourcePermission.value === 'full-access')

/* 切换资源权限：记住全局默认，已生成对话同时落库到会话 */
async function onResourcePermissionChange(resourcePermission: ResourcePermission): Promise<void> {
  await chat.updateSessionResourcePermission(resourcePermission)
}

/* 选择模型（命令格式 providerId::modelId）：全局记忆最近选择，并同步当前会话 */
async function onModelChange(command: string): Promise<void> {
  if (command === '__new_provider__') {
    router.push({ path: '/settings', query: { tab: 'providers' } })
    return
  }
  const index = command.indexOf('::')
  if (index < 0) {
    return
  }
  await chat.selectModel(Number(command.slice(0, index)), command.slice(index + 2))
}

/* 选择推理等级：落当前会话并记住全局默认 */
async function onReasoningChange(reasoningLevel: ReasoningLevel): Promise<void> {
  await chat.updateSessionReasoningLevel(reasoningLevel)
}

/* 发送按钮可用条件：有文本或有待关联文件 */
const canSend = computed(() => Boolean(draft.value.trim() || attachments.value.length > 0))

/* 打开系统文件选择框：必须已有归属项目（上传文件落到项目 tmp 目录） */
async function openFilePicker(): Promise<void> {
  if (!activeProject.value) {
    ElMessage.warning(t('project.needProject'))
    return
  }
  try {
    const files = await api.fs.upload(activeProject.value.id)
    if (files.length === 0) {
      return
    }
    const additions: WorkspaceFile[] = []
    for (const file of files) {
      const duplicate = [...attachments.value, ...additions].find((item) => {
        return item.path === file.path || isSameUploadedFile(item, file)
      })
      if (duplicate) {
        ElMessage.warning(t('chat.uploadDuplicate', [duplicate.name]))
        await trashUploaded(file.path)
        continue
      }
      additions.push(file)
    }
    attachments.value = [...attachments.value, ...additions]
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 同名附件归一：去掉重复上传生成的「 (1)」序号，便于识别同一文件再次选择 */
function baseUploadName(name: string): string {
  const dot = name.lastIndexOf('.')
  const extension = dot >= 0 ? name.slice(dot) : ''
  const base = dot >= 0 ? name.slice(0, dot) : name
  return `${base.replace(/ \(\d+\)$/, '')}${extension}`
}

/* 同名且同体积视为同一文件：上传会生成新副本，避免重复堆进 tmp */
function isSameUploadedFile(left: WorkspaceFile, right: WorkspaceFile): boolean {
  return baseUploadName(left.name) === baseUploadName(right.name) && left.size === right.size
}

/* 丢弃刚上传但未采用的文件：移入系统废纸篓，保持 tmp 干净 */
async function trashUploaded(path: string): Promise<void> {
  if (!activeProject.value) {
    return
  }
  try {
    await api.fs.trash(activeProject.value.id, path)
  } catch {
    /* 清理失败不影响待发送列表；文件仍可在工作区手动删除 */
  }
}

/* 移除单个待发送文件：同时清理已上传到 tmp 的副本 */
async function removeAttachment(path: string): Promise<void> {
  attachments.value = attachments.value.filter((file) => file.path !== path)
  if (!activeProject.value) {
    return
  }
  try {
    await api.fs.trash(activeProject.value.id, path)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 队列条目预览：无文字时展示文件名 */
function queueLabel(text: string, files: WorkspaceFile[]): string {
  if (text) {
    return text
  }
  return files.map((file) => file.name).join('、')
}

/* 发送消息：校验内容、要求新建对话已选项目，随后交由父组件提交（生成中则入队） */
function onSend(): void {
  const value = draft.value.trim()
  if (!canSend.value || props.disabled) {
    return
  }
  /* 强要求：新建对话必须先选择项目与 Agent */
  if (!chat.currentId && !project.currentId) {
    ElMessage.warning(t('project.needProject'))
    return
  }
  if (!chat.currentId && !agent.currentId) {
    ElMessage.warning(t('agent.needAgent'))
    return
  }
  if (!currentModel.value) {
    ElMessage.warning(t('chat.needModel'))
    return
  }
  /* 附件由主进程落库并在模型历史中补工作区路径，正文只保留用户输入 */
  emit('submit', value, currentResourcePermission.value, attachments.value)
  draft.value = ''
  attachments.value = []
}

/* 键盘处理：Enter 发送，Shift+Enter 保留换行；输入法组合态（中文候选）不拦截 */
function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) {
    return
  }
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    onSend()
  }
}
</script>

<template>
  <div class="composer">
    <div ref="boxRef" class="composer-box">
      <!-- 发送队列：生成中提交的内容排在当前轮之后，轮次结束自动发送 -->
      <div v-if="chat.currentQueue.length" class="composer-queue">
        <div class="composer-queue-header">
          {{ t('chat.queueTitle') }} · {{ chat.currentQueue.length }}
        </div>
        <div
          v-for="(item, index) in chat.currentQueue"
          :key="item.id"
          class="composer-queue-item"
        >
          <span class="composer-queue-index">{{ index + 1 }}</span>
          <span class="composer-queue-text" :title="queueLabel(item.text, item.attachments)">
            {{ queueLabel(item.text, item.attachments) }}
          </span>
          <DeskTooltip :content="t('chat.queueRemove')" placement="top">
            <button
              type="button"
              class="composer-queue-remove"
              @click="chat.removeQueued(item.id)"
            >
              <el-icon><Close /></el-icon>
            </button>
          </DeskTooltip>
        </div>
      </div>
      <el-input
        ref="inputRef"
        v-model="draft"
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 8 }"
        resize="none"
        :placeholder="t('chat.inputPlaceholder')"
        :disabled="disabled"
        @keydown="onKeydown"
      />
      <!-- 本轮待发送文件：仅下一条消息生效，可逐个移除 -->
      <div v-if="attachments.length" class="composer-files">
        <FileCard
          v-for="file in attachments"
          :key="file.path"
          :file="file"
          removable
          @remove="removeAttachment(file.path)"
        />
      </div>
      <div class="composer-bar">
        <div class="composer-left">
          <!-- 权限选择器：仅可查看 / 工作区内修改 / 完全权限，默认工作区内修改 -->
          <el-dropdown
            trigger="click"
            popper-class="permission-dropdown"
            @command="onResourcePermissionChange"
          >
            <span
              class="picker-trigger"
              :class="{ 'picker-trigger--danger': fullAccess }"
              :title="t('chat.resourcePermissionTip')"
            >
              <el-icon class="picker-icon">
                <Reading v-if="currentResourcePermission === 'read-only'" />
                <EditPen v-else-if="currentResourcePermission === 'workspace-write'" />
                <Unlock v-else />
              </el-icon>
              <span class="picker-name">{{ currentResourcePermissionLabel }}</span>
              <el-icon class="picker-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  command="read-only"
                  :class="{ 'picker-active': currentResourcePermission === 'read-only' }"
                >
                  <el-icon><Reading /></el-icon>{{ t('chat.resourcePermissionReadOnly') }}
                </el-dropdown-item>
                <el-dropdown-item
                  command="workspace-write"
                  :class="{ 'picker-active': currentResourcePermission === 'workspace-write' }"
                >
                  <el-icon><EditPen /></el-icon>{{ t('chat.resourcePermissionWorkspaceWrite') }}
                </el-dropdown-item>
                <el-dropdown-item
                  command="full-access"
                  class="permission-danger"
                  :class="{ 'picker-active': currentResourcePermission === 'full-access' }"
                >
                  <el-icon><Unlock /></el-icon>{{ t('chat.resourcePermissionFullAccess') }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>

          <!-- 模型选择器：二级展示供应商与模型；顶部入口新建供应商 -->
          <el-dropdown
            trigger="click"
            max-height="320px"
            popper-class="model-dropdown"
            @command="onModelChange"
          >
            <span class="picker-trigger">
              <el-icon class="picker-icon"><Cpu /></el-icon>
              <span class="picker-name">{{ currentModelLabel }}</span>
              <el-icon class="picker-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="__new_provider__">
                  + {{ t('settings.addProvider') }}
                </el-dropdown-item>
                <template v-for="item in provider.sessionProviders" :key="item.id">
                  <el-dropdown-item class="provider-group" disabled>
                    {{ item.name }}
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-for="model in item.models"
                    :key="`${item.id}::${model.id}`"
                    class="model-choice"
                    :class="{
                      'picker-active':
                        item.id === currentProviderId && model.id === currentModelId
                    }"
                    :command="`${item.id}::${model.id}`"
                  >
                    {{ model.id }}
                  </el-dropdown-item>
                </template>
              </el-dropdown-menu>
            </template>
          </el-dropdown>

          <!-- 推理等级：仅选中推理标签时展示，文案固定为 Default / Low / High / Max -->
          <el-dropdown
            v-if="showReasoning"
            trigger="click"
            popper-class="reasoning-dropdown"
            @command="onReasoningChange"
          >
            <span class="picker-trigger" :title="t('chat.reasoningTip')">
              <span class="picker-name">{{ currentReasoningLabel }}</span>
              <el-icon class="picker-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-for="level in REASONING_LEVELS"
                  :key="level"
                  :command="level"
                  :class="{ 'picker-active': currentReasoningLevel === level }"
                >
                  {{ t(REASONING_LABEL_KEYS[level]) }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>

        <div class="composer-actions">
          <!-- 上传文件：主进程选择并复制到项目 tmp，随下一条消息发送 -->
          <DeskTooltip :content="t('chat.uploadFile')" placement="top">
            <button
              type="button"
              class="attach-trigger"
              :disabled="disabled"
              @click="openFilePicker"
            >
              <el-icon><Paperclip /></el-icon>
            </button>
          </DeskTooltip>
          <el-button v-if="streaming" circle type="danger" @click="emit('stop')">
            <el-icon><VideoPause /></el-icon>
          </el-button>
          <el-button
            v-if="!streaming"
            circle
            type="primary"
            :disabled="!canSend || disabled"
            @click="onSend"
          >
            <el-icon><Promotion /></el-icon>
          </el-button>
        </div>
      </div>
    </div>

    <!-- 输入框外侧底部：会话状态信息条（会话统计 / Token 用量 / 上下文消耗） -->
    <SessionStatusBar v-if="chat.currentId" />
  </div>
</template>

<style scoped lang="scss">
/* 左右留白比正文多出滚动条宽度：与正文内容列等宽、同中心 */
.composer {
  padding: 12px var(--desk-chat-content-gutter) 0;
}

.composer-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: var(--desk-chat-width);
  margin: 0 auto;
  /* 上、左留白收紧，底部保留操作行呼吸空间 */
  padding: 8px 8px 10px 14px;
  background: var(--desk-surface-elevated);
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-xl);
  box-shadow: var(--desk-shadow-soft);
  transition:
    border-color var(--desk-motion-fast) var(--desk-motion-ease),
    box-shadow var(--desk-motion-fast) var(--desk-motion-ease);
}

/* 悬浮：轻微加深，提示可输入，不叠加位移或发光 */
.composer-box:hover {
  border-color: var(--desk-input-border-hover);
}

/* 聚焦：容器统一承接输入框焦点态（文本域本身不画边框） */
.composer-box:focus-within {
  border-color: var(--desk-input-border-focus);
  box-shadow: var(--desk-focus-ring);
}

.composer-box :deep(.el-textarea__inner) {
  background: transparent;
  box-shadow: none;
  padding: 4px 0;
  font-size: var(--desk-font-md);
  /* 用整数行高：小数行高会让 autosize 算出的高度比内容少不足 1px，空白输入框也会常驻滚动条 */
  line-height: 24px;
  color: var(--desk-text);
  /* 聊天输入框不需要常驻滚动条：8 行内自动撑高，超出后仍可滚轮 / 键盘滚动 */
  scrollbar-width: none;
}

.composer-box :deep(.el-textarea__inner),
.composer-box :deep(.el-textarea__inner:hover),
.composer-box :deep(.el-textarea__inner:focus),
.composer-box :deep(.el-textarea__inner.is-focus) {
  border: none !important;
  outline: none !important;
  box-shadow: none !important;
}

.composer-box :deep(.el-textarea__inner)::-webkit-scrollbar {
  width: 0;
  height: 0;
}

/* 发送队列：文本域上方，条目单行省略，过多时内部滚动 */
.composer-queue {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 96px;
  padding: 2px 0 4px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.composer-queue-header {
  padding: 0 2px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.composer-queue-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-sm);
  background: var(--desk-segment-bg);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  line-height: 18px;
}

.composer-queue-index {
  flex-shrink: 0;
  min-width: 16px;
  color: var(--desk-text-tertiary);
  text-align: center;
}

.composer-queue-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 底部操作行：左下选择项目/模型，右下发送/停止 */
.composer-bar {
  display: flex;
  /* 极窄宽度下兜底换行，避免左侧选择器盖住发送按钮 */
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 28px;
}

/* 左侧选择器只占剩余空间，空间不足时收缩（发送按钮不参与压缩） */
.composer-left {
  display: flex;
  /* basis 为 0：先让出空间，再按剩余宽度撑开，避免推迟发送按钮换行 */
  flex: 1 1 0;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
}

/* 附件按钮：与发送按钮同一视觉密度 */
.attach-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--desk-control-sm);
  height: var(--desk-control-sm);
  padding: 0;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  cursor: pointer;
  transition:
    color var(--desk-motion-fast) var(--desk-motion-ease),
    background var(--desk-motion-fast) var(--desk-motion-ease);
}

.attach-trigger:hover:not(:disabled) {
  color: var(--desk-text);
  background: var(--desk-primary-soft);
}

.attach-trigger:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

/* 待发送文件区：输入框与底部操作行之间自动换行 */
.composer-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 2px 0;
}

.composer-queue-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: var(--desk-radius-xs);
  background: transparent;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
  transition:
    color var(--desk-motion-fast) var(--desk-motion-ease),
    background var(--desk-motion-fast) var(--desk-motion-ease);
}

.composer-queue-remove:hover {
  color: var(--desk-text);
  background: var(--desk-primary-soft);
}

/* 无边框选择器触发器：图标 + 内容 + 向下角标 */
.picker-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 220px;
  /* 允许收缩到内容宽度以下，配合 picker-name 省略号 */
  min-width: 0;
  min-height: var(--desk-control-sm);
  box-sizing: border-box;
  padding: 4px 8px;
  border-radius: var(--desk-radius-md);
  cursor: pointer;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  line-height: 20px;
  outline: none;
  transition:
    color var(--desk-motion-fast) var(--desk-motion-ease),
    background var(--desk-motion-fast) var(--desk-motion-ease);
}

.picker-trigger:hover {
  color: var(--desk-text);
  background: var(--desk-primary-soft);
}

/* 完全权限：入口图标与文案转危险色，提示当前处于全局读写 */
.picker-trigger.picker-trigger--danger,
.picker-trigger.picker-trigger--danger:hover {
  color: var(--desk-danger);
}

.picker-trigger .picker-icon,
.picker-trigger .picker-arrow {
  flex-shrink: 0;
  font-size: var(--desk-font-sm);
}

.picker-trigger .picker-name {
  /* min-width: 0 是省略号生效的前提：否则 flex 项按内容撑开 */
  min-width: 0;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:deep(.el-dropdown) {
  outline: none;
  /* 下拉触发器作为 flex 项参与收缩，长模型名优先截断 */
  min-width: 0;
  flex: 0 1 auto;
}

/* 选择器下拉：当前项与悬浮项同底色；下拉项图标与文案留白 */
:deep(.el-dropdown-menu__item.picker-active) {
  background: var(--el-dropdown-menuItem-hover-fill);
  color: var(--desk-primary);
  font-weight: 600;
}

:deep(.el-dropdown-menu__item.picker-active .el-icon) {
  color: var(--desk-primary);
}

.composer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
</style>
