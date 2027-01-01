<!--
  ChatComposer（对话输入区）
  新建对话与底部浮动输入共用：发送队列、待发送附件、输入框与操作按钮

  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { t } from '@/i18n'
import ChatFileCard from './ChatFileCard.vue'
import type { SessionAttachment } from '@/modules/business/session/types'
import type { QueuedMessage } from '../composables/useMessageQueue'

const props = defineProps<{
  /* new：新建对话居中输入；docked：会话底部浮动输入 */
  variant: 'new' | 'docked'
  attachments: SessionAttachment[]
  queue?: QueuedMessage[]
  generating: boolean
  busy: boolean
  uploading: boolean
  downloadUrl: (file: SessionAttachment) => string
}>()
const inputText = defineModel<string>({ required: true })
const emit = defineEmits<{
  send: []
  stop: []
  upload: []
  removeAttachment: [file: SessionAttachment]
  removeQueue: [id: string]
}>()

const inputRef = ref<{ focus: () => void }>()

const placeholder = computed(() => props.generating ? t('business.chat.queuePlaceholder') : t('business.chat.inputPlaceholder'))
const autosize = computed(() => (props.variant === 'new' ? { minRows: 2, maxRows: 5 } : { minRows: 1, maxRows: 5 }))
const empty = computed(() => !inputText.value.trim() && props.attachments.length === 0)
const sendDisabled = computed(() => props.busy || props.uploading || empty.value)

/** 队列预览文案：正文优先，仅有附件时取首个文件名 */
function queueLabel(item: QueuedMessage) {
  return item.text || item.attachments[0]?.name || ''
}

/** 供页面在新建 / 编辑消息时聚焦输入框 */
function focus() {
  inputRef.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <div class="chat-composer" :class="variant">
    <div class="chat-input-inner">
      <!-- 发送队列：生成中提交的内容排队，当前轮结束后自动发送 -->
      <div v-if="variant === 'docked' && queue?.length" class="chat-queue">
        <div class="chat-queue-header">{{ t('business.chat.queueTitle') }} · {{ queue.length }}</div>
        <div v-for="(item, index) in queue" :key="item.id" class="chat-queue-item">
          <span class="chat-queue-index">{{ index + 1 }}</span>
          <span class="chat-queue-text" :title="queueLabel(item)">{{ queueLabel(item) }}</span>
          <button type="button" class="chat-queue-remove" :title="t('business.chat.queueRemove')" @click="emit('removeQueue', item.id)">
            <el-icon><Close /></el-icon>
          </button>
        </div>
      </div>
      <div v-if="attachments.length" class="composer-files">
        <ChatFileCard
          v-for="file in attachments"
          :key="file.path"
          :file="file"
          removable
          :download-url="downloadUrl(file)"
          @remove="emit('removeAttachment', file)"
        />
      </div>
      <el-input
        ref="inputRef"
        v-model="inputText"
        type="textarea"
        :autosize="autosize"
        resize="none"
        :placeholder="placeholder"
        @keydown.enter.exact.prevent="emit('send')"
      />
      <div class="input-footer">
        <span class="input-tip">{{ t('business.chat.enterTip') }}</span>
        <el-button text circle :loading="uploading" :title="t('business.chat.uploadFile')" @click="emit('upload')">
          <el-icon><Paperclip /></el-icon>
        </el-button>
        <el-button
          v-if="variant === 'docked' && generating"
          circle
          type="danger"
          :title="t('business.chat.stop')"
          @click="emit('stop')"
        >
          <el-icon><VideoPause /></el-icon>
        </el-button>
        <el-button
          v-else
          circle
          type="primary"
          :disabled="sendDisabled"
          :title="t('business.chat.send')"
          @click="emit('send')"
        >
          <el-icon><Promotion /></el-icon>
        </el-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 底部输入框：浮层内卡片式输入，宽度与内容列保持一致 */
.chat-composer.docked {
  position: relative;
  display: flex;
  justify-content: center;
  /* 左右内边距与对话正文区一致（右侧为导航轨预留宽度），保证输入框与消息列对齐 */
  padding: 12px 44px 20px 24px;
  background: linear-gradient(180deg, transparent 0%, var(--ac-surface) 32%);
  pointer-events: none;
}

.chat-composer.new {
  width: 100%;
}

.chat-input-inner {
  width: 100%;
  max-width: var(--chat-column-width);
  padding: 10px 12px 8px;
  background: var(--ac-input-bg);
  border: 1px solid var(--ac-input-border);
  border-radius: 16px;
  box-shadow: var(--ac-shadow);
  pointer-events: auto;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    box-shadow 0.2s;

  &:focus-within {
    background: var(--ac-surface);
    /* 只掺入少量品牌色 + 柔和大范围光晕，避免聚焦态出现生硬深色描边 */
    border-color: color-mix(in srgb, var(--el-color-primary) 30%, var(--ac-input-border));
    box-shadow:
      0 0 0 3px color-mix(in srgb, var(--el-color-primary) 10%, transparent),
      var(--ac-shadow);
  }
}

/* 新建对话与底部输入框共用卡片内输入框样式 */
.chat-composer :deep(.el-textarea__inner) {
  padding: 4px;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font-size: 14px;
}

/* 发送队列：多行排队消息，超出内部滚动；不挤压输入框 */
.chat-queue {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 120px;
  padding: 2px 0 6px;
  overflow-y: auto;
}

.chat-queue-header {
  padding: 0 2px;
  font-size: 12px;
  color: var(--ac-text-secondary);
}

.chat-queue-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px 4px 8px;
  border: 1px solid var(--ac-border);
  border-radius: 8px;
  background: var(--ac-surface);
  color: var(--ac-text-regular);
  font-size: 12px;
  line-height: 18px;
}

.chat-queue-index {
  flex-shrink: 0;
  min-width: 16px;
  color: var(--ac-text-muted);
  text-align: center;
}

.chat-queue-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-queue-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ac-text-muted);
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease;

  &:hover {
    color: var(--ac-text-regular);
    background: var(--ac-hover-bg);
  }
}

.input-footer {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;

  .input-tip {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    color: var(--ac-text-secondary);
  }
}

/* 输入框待发送附件：轻量换行排列 */
.composer-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}

@media (max-width: 992px) {
  .chat-composer.docked {
    padding: 8px calc(12px + env(safe-area-inset-right, 0px)) calc(12px + env(safe-area-inset-bottom, 0px))
      calc(12px + env(safe-area-inset-left, 0px));
  }

  /* iOS 聚焦字号小于 16px 的输入框会自动放大页面 */
  .chat-composer :deep(.el-textarea__inner) {
    font-size: 16px;
  }
}
</style>
