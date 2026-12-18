<script setup lang="ts">
/*
 * Bot 项目会话操作卡：呈现 session.create / session.send 的同步消息。
 * 任务进度与完成不再生成事件卡，只在固定任务卡与完成正文中体现。
 * @author xuxueli 2026-12-13
 */
import { computed } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { parseBotEventValue, type BotEvent } from '../../shared'

const props = defineProps<{
  event: BotEvent
  content: string
}>()
const emit = defineEmits<{ open: [sessionId: number] }>()

const projectStore = useProjectStore()

const payload = computed(() => parseBotEventValue(props.event))
const kind = computed(() => props.event.eventType.split('.').pop() ?? '')
const projectId = computed(() => Number(payload.value.projectId) || 0)
const projectName = computed(
  () => projectStore.projects.find((item) => item.id === projectId.value)?.name ?? ''
)
const sessionId = computed(() => Number(payload.value.sessionId) || 0)
</script>

<template>
  <div class="event-card" :class="kind">
    <div class="event-head">
      <span class="event-badge">{{ t(`bot.event.${kind}`) }}</span>
      <span v-if="projectName" class="event-project">{{ projectName }}</span>
    </div>
    <div class="event-text">{{ content }}</div>
    <div v-if="sessionId" class="event-foot">
      <el-button plain type="primary" size="small" @click="emit('open', sessionId)">
        {{ t('bot.taskCard.open') }}
      </el-button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.event-card {
  padding: 10px 12px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.event-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.event-badge {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
  white-space: nowrap;
}

.event-badge::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.event-project {
  min-width: 0;
  overflow: hidden;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-text {
  margin-top: 8px;
  color: var(--desk-text);
  font-size: var(--desk-font-sm);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.event-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>
