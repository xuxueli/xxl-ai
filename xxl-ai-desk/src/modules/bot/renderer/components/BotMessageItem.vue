<script setup lang="ts">
/*
 * Bot 单条消息：用户气泡 / Bot Markdown 正文与任务卡 / 系统通知，悬浮展示时间与复制。
 * @author xuxueli 2026-12-13
 */
import { computed } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { MarkdownBlock } from '@modules/common/renderer/components'
import { BOT_EVENT, parseBotEventValue, type BotMessageDTO } from '../../shared'
import { formatTime } from '../utils/format'
import BotEventCard from './BotEventCard.vue'
import BotTaskCard from './BotTaskCard.vue'

const props = defineProps<{ message: BotMessageDTO }>()

const emit = defineEmits<{
  edit: [content: string]
  remove: []
  openSession: [sessionId: number]
}>()

/* 本回合创建的任务：创建事件记录任务 id，步骤进度由任务表实时驱动 */
const taskIds = computed(() =>
  props.message.events
    .filter((event) => event.eventType === BOT_EVENT.taskCreate)
    .map((event) => Number(parseBotEventValue(event).taskId) || 0)
    .filter((taskId) => taskId > 0)
)

/* 对话回复：带 chat.reply 或历史消息没有事件时按正文渲染 */
const isChatReply = computed(
  () =>
    props.message.events.length === 0 ||
    props.message.events.some((event) => event.eventType === BOT_EVENT.chatReply)
)

/* 任务同步事件：交给固定卡片呈现，正文不再重复渲染 */
const eventCards = computed(() =>
  props.message.events.filter(
    (event) => event.eventType !== BOT_EVENT.chatReply && event.eventType !== BOT_EVENT.taskCreate
  )
)

/* 发送时间 */
const timeText = computed(() => formatTime(props.message.addTime))

/* 失败 / 中止提示 */
const statusNote = computed(() => {
  if (props.message.error) {
    return props.message.error
  }
  return props.message.status === 'aborted' ? t('bot.chat.aborted') : ''
})

/* 复制正文 */
async function copyContent(): Promise<void> {
  if (!props.message.content) {
    return
  }
  await navigator.clipboard.writeText(props.message.content)
}

function editContent(): void {
  emit('edit', props.message.content)
}

function removeMessage(): void {
  emit('remove')
}
</script>

<template>
  <div class="message" :class="message.role" :data-message-id="message.id">
    <div v-if="message.role === 'notice'" class="notice">
      {{ message.content }}
    </div>
    <div v-else class="message-body">
      <template v-if="message.role === 'user'">
        <div class="user-bubble">{{ message.content }}</div>
      </template>
      <template v-else>
        <MarkdownBlock v-if="message.content && isChatReply" :content="message.content" />
        <div v-if="taskIds.length" class="task-cards">
          <BotTaskCard
            v-for="taskId in taskIds"
            :key="taskId"
            :task-id="taskId"
            @open="emit('openSession', $event)"
          />
        </div>
        <div v-if="eventCards.length" class="event-cards">
          <BotEventCard
            v-for="event in eventCards"
            :key="`${event.eventType}-${event.seq}`"
            :event="event"
            :content="message.content"
            @open="emit('openSession', $event)"
          />
        </div>
        <div
          v-if="!message.content && message.status === 'running' && !eventCards.length"
          class="typing"
        >
          <span></span><span></span><span></span>
        </div>
        <div v-if="statusNote" class="status-note" :class="{ error: message.status === 'error' }">
          {{ statusNote }}
        </div>
      </template>
      <div v-if="message.status !== 'running'" class="message-actions">
        <span class="message-time">{{ timeText }}</span>
        <el-tooltip v-if="message.content" :content="t('common.copy')">
          <el-icon class="action" @click="copyContent"><CopyDocument /></el-icon>
        </el-tooltip>
        <el-tooltip :content="t('common.delete')">
          <el-icon class="action" @click="removeMessage"><Delete /></el-icon>
        </el-tooltip>
        <el-tooltip v-if="message.role === 'user'" :content="t('chat.editAndRetry')">
          <el-icon class="action" @click="editContent"><EditPen /></el-icon>
        </el-tooltip>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.message {
  display: flex;
  padding: 14px 0;
}

.message.user {
  justify-content: flex-end;
}

.message.notice {
  justify-content: center;
}

.message:not(.user):not(.notice) .message-body {
  width: 100%;
}

.message-body {
  min-width: 0;
}

.message.user .message-body {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  max-width: 84%;
}

.user-bubble {
  padding: 12px 16px;
  border-radius: var(--desk-radius-xl) var(--desk-radius-xl) var(--desk-radius-xs) var(--desk-radius-xl);
  background: var(--desk-bubble-user);
  color: var(--desk-bubble-user-text);
  font-size: var(--desk-font-base);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.notice {
  max-width: 80%;
  padding: 4px 10px;
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  text-align: center;
}

.task-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
}

.event-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.typing {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
}

.typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--desk-text-tertiary);
  animation: bot-typing 1.2s infinite ease-in-out;
}

.typing span:nth-child(2) {
  animation-delay: var(--desk-motion-fast);
}

.typing span:nth-child(3) {
  animation-delay: 0.3s;
}

@keyframes bot-typing {
  0%,
  80%,
  100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  40% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

.status-note {
  margin-top: 6px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.status-note.error {
  color: var(--desk-danger);
}

.message-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
  opacity: 0;
  transition: opacity var(--desk-motion-fast) ease;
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
