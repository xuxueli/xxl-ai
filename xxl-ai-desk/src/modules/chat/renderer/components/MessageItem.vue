<script setup lang="ts">
/*
 * 单条消息：用户气泡 / 助手执行过程（MessageTimeline）+ 悬浮操作。
 * @author xuxueli 2026-10-18
 */
import { computed, ref } from 'vue'
import type { CSSProperties } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { DeskTooltip } from '@modules/common/renderer/components'
import { writeClipboard } from '@modules/common/renderer/utils/clipboard'
import FileCard from '@modules/chat/renderer/components/FileCard.vue'
import { formatTime } from '@modules/chat/renderer/utils/format'
import MessageTimeline from '@modules/chat/renderer/components/MessageTimeline.vue'
import type { UiMessage } from '@modules/chat/renderer/types'

const props = defineProps<{
  message: UiMessage
  baseDir?: string
  active?: boolean
  sessionId: number
}>()
const emit = defineEmits<{ edit: [content: string]; remove: [] }>()

/* 每条消息在鼠标悬浮时展示的时间文案（当天仅时分，跨天补充月日） */
const timeText = computed(() => formatTime(props.message.addTime))

/* 长用户消息默认折叠为固定行数，避免整块气泡压过助手正文 */
const LONG_MESSAGE_CHARS = 480
const LONG_MESSAGE_LINES = 12
/* 折叠行数经 CSS 变量传给气泡样式，避免 JS 与 SCSS 两处维护行数 */
const bubbleStyle = { '--bubble-lines': String(LONG_MESSAGE_LINES) } as CSSProperties
const expanded = ref(false)
const collapsible = computed(
  () =>
    props.message.role === 'user' &&
    (props.message.content.length > LONG_MESSAGE_CHARS ||
      props.message.content.split('\n').length > LONG_MESSAGE_LINES)
)

/* 复制消息正文到剪贴板 */
async function copyContent(): Promise<void> {
  if (!props.message.content) {
    return
  }
  await writeClipboard(props.message.content)
}

/* 编辑（仅用户消息）：把内容回填到输入框由父组件处理 */
function editContent(): void {
  emit('edit', props.message.content)
}

/* 删除当前消息（由父组件处理落库与移除） */
function removeMessage(): void {
  emit('remove')
}
</script>

<template>
  <div class="message" :class="message.role">
    <div class="message-body">
      <!-- 用户消息：文本气泡 + 上传文件卡片 -->
      <template v-if="message.role === 'user'">
        <div v-if="message.content" class="user-bubble-wrap">
          <div
            class="user-bubble"
            :class="{ 'is-collapsed': collapsible && !expanded }"
            :style="bubbleStyle"
          >
            {{ message.content }}
          </div>
          <button
            v-if="collapsible"
            type="button"
            class="bubble-toggle"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            {{ expanded ? t('common.collapse') : t('common.expand') }}
            <el-icon><ArrowUp v-if="expanded" /><ArrowDown v-else /></el-icon>
          </button>
        </div>
        <div v-if="message.attachments.length" class="message-files">
          <FileCard
            v-for="file in message.attachments"
            :key="file.path"
            :file="file"
          />
        </div>
      </template>

      <!-- 助手消息：执行过程时间线 + 最终答复 -->
      <MessageTimeline
        v-else
        :message="message"
        :base-dir="props.baseDir"
        :active="props.active"
        :session-id="props.sessionId"
      />

      <!-- 悬浮操作：发送时间 + 复制/删除/编辑 -->
      <div v-if="!message.pending" class="message-actions">
        <span class="message-time">{{ timeText }}</span>
        <DeskTooltip :content="t('common.copy')">
          <el-icon class="action" @click="copyContent"><CopyDocument /></el-icon>
        </DeskTooltip>
        <DeskTooltip :content="t('common.delete')">
          <el-icon class="action" @click="removeMessage"><Delete /></el-icon>
        </DeskTooltip>
        <!-- 仅用户消息：编辑后重新回答（内容回填输入框） -->
        <DeskTooltip v-if="message.role === 'user'" :content="t('chat.editAndRetry')">
          <el-icon class="action" @click="editContent"><EditPen /></el-icon>
        </DeskTooltip>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.message {
  display: flex;
  padding: 14px 0;
}

/* 用户消息：贴内容列右边界 */
.message.user {
  justify-content: flex-end;
}

/* 助手内容：占满内容列，从左边界起排，不超列宽 */
.message:not(.user) .message-body {
  width: 100%;
}

.message-body {
  /* flex 子项默认最小宽度为内容宽度，置 0 才允许随内容列一起收窄 */
  min-width: 0;
}

/* 用户气泡：按内容收缩，且不超过内容列的 84% */
.message.user .message-body {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  max-width: 84%;
}

.user-bubble-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 0;
  max-width: 100%;
}

.user-bubble {
  background: var(--desk-bubble-user);
  color: var(--desk-bubble-user-text);
  border: 1px solid var(--desk-border);
  padding: 10px 14px;
  border-radius: var(--desk-radius-xl) var(--desk-radius-xl) var(--desk-radius-xs) var(--desk-radius-xl);
  font-size: var(--desk-font-md);
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 折叠：固定显示 12 行，点击下方「展开」查看全文 */
.user-bubble.is-collapsed {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--bubble-lines);
  overflow: hidden;
}

.bubble-toggle {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-top: 4px;
  padding: 2px 4px;
  border: none;
  border-radius: var(--desk-radius-sm);
  background: transparent;
  color: var(--desk-primary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
}

.bubble-toggle:hover {
  color: var(--desk-primary-hover);
  text-decoration: underline;
}

/* 用户附件：气泡下方右对齐，与气泡间距 6px */
.message-files {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 6px;
}

.message-actions {
  margin-top: 4px;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  opacity: 0;
  transition: opacity var(--desk-motion-fast) var(--desk-motion-ease);
}

.message.user .message-actions {
  justify-content: flex-end;
}

.message:hover .message-actions {
  opacity: 1;
}

.message-time {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  user-select: none;
}

.action {
  font-size: var(--desk-font-base);
  color: var(--desk-text-tertiary);
  cursor: pointer;
}

.action:hover {
  color: var(--desk-primary);
}
</style>
