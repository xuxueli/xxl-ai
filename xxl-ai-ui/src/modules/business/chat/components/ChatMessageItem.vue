<!--
  ChatMessageItem（单条对话消息）
  助手执行过程时间线 / 访客消息与附件 + 底部时间与操作按钮。

  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import { t } from '@/i18n'
import MessageTimeline from './MessageTimeline.vue'
import ChatFileCard from './ChatFileCard.vue'
import { formatMessageTime } from '../utils/time'
import type { SessionAttachment } from '@/modules/business/session/types'
import type { ChatMessage } from '../types'

defineProps<{
  message: ChatMessage
  fileLinkBase: string
  downloadUrl: (file: SessionAttachment) => string
  loadEvents?: (message: ChatMessage) => Promise<void>
}>()
const emit = defineEmits<{
  copy: []
  delete: []
  edit: []
}>()
</script>

<template>
  <div class="msg-row" :class="message.role" :data-message-id="message.id">
    <div class="msg-body">
      <div class="msg-bubble">
        <!-- 助手消息：执行过程时间线（思考 / 工具 / 正文 + 轮次状态） -->
        <MessageTimeline
          v-if="message.role === 'assistant'"
          :message="message"
          :file-link-base="fileLinkBase"
          :load-events="loadEvents"
        />
        <!-- 访客输入：文本 + 附件卡片 -->
        <div v-else class="user-message">
          <span v-if="message.content" class="user-text">{{ message.content }}</span>
          <div v-if="message.attachments?.length" class="message-files">
            <ChatFileCard
              v-for="file in message.attachments"
              :key="file.path"
              :file="file"
              :download-url="downloadUrl(file)"
            />
          </div>
        </div>
      </div>
      <!-- 底部操作：发送时间 + 复制 / 删除 /（用户消息）编辑 -->
      <div v-if="!message.pending" class="message-actions">
        <span class="message-time">{{ formatMessageTime(message.addTime) }}</span>
        <el-tooltip :content="t('common.copy')" placement="bottom">
          <el-icon class="action" @click="emit('copy')"><CopyDocument /></el-icon>
        </el-tooltip>
        <el-tooltip :content="t('common.delete')" placement="bottom">
          <el-icon class="action" @click="emit('delete')"><Delete /></el-icon>
        </el-tooltip>
        <el-tooltip v-if="message.role === 'user'" :content="t('business.chat.editAndRetry')" placement="bottom">
          <el-icon class="action" @click="emit('edit')"><EditPen /></el-icon>
        </el-tooltip>
      </div>
    </div>
  </div>
</template>

<style scoped>
.msg-row {
  display: flex;
  /* 内容列整体居中：宽屏保持最大宽度，窄屏随容器收缩 */
  width: 100%;
  max-width: var(--chat-column-width);
  margin: 0 auto 20px;

  &.assistant {
    justify-content: flex-start;
  }

  &.user {
    justify-content: flex-end;
  }

  .msg-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  /* 模型回复：宽度占满内容列，左对齐 */
  &.assistant .msg-body {
    flex: 1;
    max-width: 100%;
  }

  /* 用户输入：靠右对齐，最宽不超过内容列的 80% */
  &.user .msg-body {
    align-items: flex-end;
    max-width: 80%;
  }

  .msg-bubble {
    max-width: 100%;
    border-radius: 12px;
    font-size: var(--chat-font-base);
    line-height: 1.75;
    word-break: break-word;
    white-space: pre-wrap;
  }

  &.assistant .msg-bubble {
    padding: 0;
    background: transparent;
    color: var(--chat-text);
  }

  &.user .msg-bubble {
    padding: 10px 16px;
    background: var(--ac-user-bubble);
    color: var(--chat-text);
  }

  /* 底部操作：默认隐藏，鼠标悬浮展示（时间 + 复制 / 删除 / 编辑） */
  .message-actions {
    margin-top: 4px;
    display: flex;
    align-items: center;
    gap: 10px;
    line-height: 1.4;
    opacity: 0;
    transition: opacity 0.15s ease;
  }

  &.user .message-actions {
    justify-content: flex-end;
  }

  &:hover .message-actions {
    opacity: 1;
  }

  .message-time {
    font-size: var(--chat-font-xs);
    color: var(--chat-text-quaternary);
    user-select: none;
  }

  .message-actions .action {
    font-size: var(--chat-font-base);
    color: var(--chat-text-quaternary);
    cursor: pointer;
    transition: color 0.15s ease;

    &:hover {
      color: var(--el-color-primary);
    }
  }
}

/* 用户消息：正文 + 附件卡片 */
.user-message {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.user-text {
  white-space: pre-wrap;
  word-break: break-word;
}

.message-files {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}
</style>
