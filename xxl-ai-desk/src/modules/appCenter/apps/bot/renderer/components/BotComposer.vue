<script setup lang="ts">
/*
 * Bot 输入框：文本输入、模型切换、发送 / 停止与发送队列。
 * @author xuxueli 2026-12-13
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { REASONING_LEVELS, type ReasoningLevel } from '@modules/common/shared/model'
import { REASONING_LABEL_KEYS } from '@modules/common/renderer/utils/sessionOptions'

interface QueueItem {
  id: string
  text: string
}

interface ModelProvider {
  id: number
  name: string
  models: Array<{ id: string }>
}

const props = defineProps<{
  streaming: boolean
  disabled: boolean
  queue: QueueItem[]
  modelKey: string
  modelProviders: ModelProvider[]
  reasoningLevel: ReasoningLevel
  showReasoning: boolean
}>()

const emit = defineEmits<{
  send: [text: string]
  stop: []
  changeModel: [value: string]
  changeReasoning: [level: ReasoningLevel]
  removeQueued: [id: string]
}>()

const draft = ref('')
const inputRef = ref()

const canSend = computed(() => Boolean(draft.value.trim()) && !props.disabled)

const currentReasoningLabel = computed(() =>
  t(REASONING_LABEL_KEYS[props.reasoningLevel])
)

const currentModelLabel = computed(() => {
  const modelId = props.modelKey.split('::')[1] ?? ''
  return modelId || t('bot.chat.modelMissing')
})

function focusInput(): void {
  if (props.disabled) {
    return
  }
  inputRef.value?.focus()
}

function onSend(): void {
  if (!canSend.value) {
    return
  }
  const text = draft.value.trim()
  draft.value = ''
  emit('send', text)
}

function onKeydown(event: Event | KeyboardEvent): void {
  if (!(event instanceof KeyboardEvent)) {
    return
  }
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    onSend()
  }
}

watch(
  () => props.disabled,
  (disabled) => {
    if (!disabled) {
      void nextTick(focusInput)
    }
  }
)

function setDraft(text: string): void {
  draft.value = text
  void nextTick(focusInput)
}

defineExpose({ setDraft })

onMounted(() => {
  focusInput()
})
</script>

<template>
  <div class="composer">
    <div class="composer-box">
      <div v-if="queue.length" class="composer-queue">
        <div class="composer-queue-header">
          {{ t('bot.chat.queueTitle') }} · {{ queue.length }}
        </div>
        <div v-for="(item, index) in queue" :key="item.id" class="composer-queue-item">
          <span class="composer-queue-index">{{ index + 1 }}</span>
          <span class="composer-queue-text" :title="item.text">{{ item.text }}</span>
          <button
            type="button"
            class="composer-queue-remove"
            :aria-label="t('bot.chat.queueRemove')"
            @click="emit('removeQueued', item.id)"
          >
            <el-icon><Close /></el-icon>
          </button>
        </div>
      </div>

      <el-input
        ref="inputRef"
        v-model="draft"
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 8 }"
        resize="none"
        :placeholder="t('bot.chat.placeholder')"
        :disabled="disabled"
        @keydown="onKeydown"
      />

      <div class="composer-bar">
        <div class="composer-left">
          <el-dropdown
            trigger="click"
            max-height="320px"
            @command="(value: string) => emit('changeModel', value)"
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
                <template v-for="item in modelProviders" :key="item.id">
                  <el-dropdown-item class="provider-group" disabled>
                    {{ item.name }}
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-for="model in item.models"
                    :key="`${item.id}::${model.id}`"
                    :command="`${item.id}::${model.id}`"
                    :class="{ 'picker-active': `${item.id}::${model.id}` === modelKey }"
                  >
                    {{ model.id }}
                  </el-dropdown-item>
                </template>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-dropdown
            v-if="showReasoning"
            trigger="click"
            @command="(value: ReasoningLevel) => emit('changeReasoning', value)"
          >
            <span class="picker-trigger">
              <span class="picker-name">{{ currentReasoningLabel }}</span>
              <el-icon class="picker-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-for="level in REASONING_LEVELS"
                  :key="level"
                  :command="level"
                  :class="{ 'picker-active': level === reasoningLevel }"
                >
                  {{ t(REASONING_LABEL_KEYS[level]) }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>

        <div class="composer-actions">
          <el-button v-if="streaming" circle type="danger" @click="emit('stop')">
            <el-icon><VideoPause /></el-icon>
          </el-button>
          <el-button circle type="primary" :disabled="!canSend" @click="onSend">
            <el-icon><Promotion /></el-icon>
          </el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.composer {
  padding: 12px var(--desk-chat-content-gutter) 16px;
}

.composer-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: var(--desk-chat-width);
  margin: 0 auto;
  padding: 8px 8px 10px 14px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-xl);
  background: var(--desk-surface-elevated);
  box-shadow: var(--desk-shadow-soft);
  transition:
    border-color var(--desk-motion-fast) var(--desk-motion-ease),
    box-shadow var(--desk-motion-fast) var(--desk-motion-ease);
}

.composer-box:hover {
  border-color: var(--desk-input-border-hover);
}

/* 聚焦：容器统一承接输入框焦点态（文本域本身不画边框） */
.composer-box:focus-within {
  border-color: var(--desk-input-border-focus);
  box-shadow: var(--desk-focus-ring);
}

.composer-box :deep(.el-textarea__inner) {
  padding: 4px 0;
  background: transparent;
  box-shadow: none;
  font-size: var(--desk-font-base);
  line-height: 1.6;
}

.composer-box :deep(.el-textarea__inner),
.composer-box :deep(.el-textarea__inner:hover),
.composer-box :deep(.el-textarea__inner:focus),
.composer-box :deep(.el-textarea__inner.is-focus) {
  border: none !important;
  outline: none !important;
  box-shadow: none !important;
}

.composer-queue {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 96px;
  padding: 2px 0 4px;
  overflow: auto;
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
  border-radius: var(--desk-radius-sm);
  background: var(--desk-surface-panel);
  font-size: var(--desk-font-xs);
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
  color: var(--desk-text-secondary);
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
}

.composer-queue-remove:hover {
  color: var(--desk-text);
  background: var(--desk-primary-soft);
}

.composer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 28px;
}

.composer-left {
  display: flex;
  flex: 1 1 0;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
}

.picker-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 260px;
  min-height: var(--desk-control-sm);
  padding: 0 8px;
  border-radius: var(--desk-radius-sm);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
  transition:
    color var(--desk-motion-fast) var(--desk-motion-ease),
    background var(--desk-motion-fast) var(--desk-motion-ease);
}

.picker-trigger:hover {
  color: var(--desk-text);
  background: var(--desk-primary-soft);
}

.picker-trigger .picker-icon,
.picker-trigger .picker-arrow {
  flex-shrink: 0;
  font-size: var(--desk-font-sm);
}

.picker-trigger .picker-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

:deep(.el-dropdown) {
  min-width: 0;
  outline: none;
}

:deep(.el-dropdown-menu__item.picker-active) {
  background: var(--el-dropdown-menuItem-hover-fill);
  color: var(--desk-primary);
  font-weight: 600;
}

:deep(.el-dropdown-menu__item.provider-group) {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}
</style>
