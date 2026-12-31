<script setup lang="ts">
/*
 * Bot 任务 Dock：固定在会话区底部，支持多任务并行展示与标签切换；
 * 选中卡片实时展示步骤 / 进度；任务终态后保留卡片缓慢闪烁 5s 再移除。
 * @author xuxueli 2026-12-19
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import type { BotTaskDTO, BotTaskStatus } from '../../shared'
import { useBotStore } from '../store'
import BotTaskCard from './BotTaskCard.vue'

const emit = defineEmits<{ open: [sessionId: number] }>()
const store = useBotStore()

/* 正在退场的任务 id：终态后保留到 5s 闪烁动画结束 */
const exiting = ref<Set<number>>(new Set())
/* 当前选中的任务 id */
const selectedId = ref(0)
const exitTimers = new Map<number, ReturnType<typeof setTimeout>>()
const previousStatus = new Map<number, BotTaskStatus>()

function isActive(status: BotTaskStatus): boolean {
  return status === 'pending' || status === 'running'
}

function isTerminal(status: BotTaskStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled'
}

/* 可展示任务：活跃任务 + 正在闪烁退场的终态任务；按 id 固定顺序避免切换跳动 */
const visibleTasks = computed(() =>
  store.tasks
    .filter((task) => isActive(task.status) || exiting.value.has(task.id))
    .sort((a, b) => a.id - b.id)
)

const selectedTask = computed<BotTaskDTO | null>(
  () => visibleTasks.value.find((task) => task.id === selectedId.value) ?? null
)

/* 选中项失效时回退到最新的活跃任务，其次任一可见任务 */
function syncSelection(): void {
  const list = visibleTasks.value
  if (list.length === 0) {
    selectedId.value = 0
    return
  }
  if (list.some((task) => task.id === selectedId.value)) {
    return
  }
  const active = list.filter((task) => isActive(task.status))
  selectedId.value = (active.at(-1) ?? list[0]).id
}

function finishExit(taskId: number): void {
  const timer = exitTimers.get(taskId)
  if (timer) {
    clearTimeout(timer)
    exitTimers.delete(taskId)
  }
  if (!exiting.value.has(taskId)) {
    return
  }
  const next = new Set(exiting.value)
  next.delete(taskId)
  exiting.value = next
  if (selectedId.value === taskId) {
    selectedId.value = 0
  }
  syncSelection()
}

function beginExit(taskId: number): void {
  if (exiting.value.has(taskId)) {
    return
  }
  exiting.value = new Set([...exiting.value, taskId])
  /* 兜底：动画未触发 animationend（如系统减少动效）时仍移除；正常动画为 5s */
  exitTimers.set(
    taskId,
    setTimeout(() => finishExit(taskId), 5600)
  )
}

watch(
  () => store.tasks.map((task) => `${task.id}:${task.status}`).join('|'),
  () => {
    const next = new Map<number, BotTaskStatus>()
    const addedActive: number[] = []
    for (const task of store.tasks) {
      next.set(task.id, task.status)
      const previous = previousStatus.get(task.id)
      if (previous && isActive(previous) && isTerminal(task.status)) {
        beginExit(task.id)
      }
      if (!previous && isActive(task.status)) {
        addedActive.push(task.id)
      }
    }
    previousStatus.clear()
    for (const [taskId, status] of next) {
      previousStatus.set(taskId, status)
    }
    /* 新创建任务自动选中，便于立即看到新卡片 */
    if (addedActive.length > 0) {
      selectedId.value = Math.max(...addedActive)
    }
    for (const taskId of [...exiting.value]) {
      const task = store.tasks.find((item) => item.id === taskId)
      if (!task || isActive(task.status)) {
        finishExit(taskId)
      }
    }
    syncSelection()
  },
  { immediate: true }
)

function onAnimationEnd(taskId: number, event: AnimationEvent): void {
  if (event.target !== event.currentTarget || !exiting.value.has(taskId)) {
    return
  }
  finishExit(taskId)
}

onBeforeUnmount(() => {
  for (const timer of exitTimers.values()) {
    clearTimeout(timer)
  }
  exitTimers.clear()
})
</script>

<template>
  <div v-if="visibleTasks.length > 0" class="task-dock">
    <div class="task-dock-inner">
      <div v-if="visibleTasks.length > 1" class="task-tabs" role="tablist">
        <button
          v-for="task in visibleTasks"
          :key="task.id"
          type="button"
          role="tab"
          class="task-tab"
          :class="[
            task.status,
            { active: task.id === selectedTask?.id, exiting: exiting.has(task.id) }
          ]"
          :aria-selected="task.id === selectedTask?.id"
          :title="task.title || t('bot.event.task', [task.id])"
          @click="selectedId = task.id"
          @animationend="onAnimationEnd(task.id, $event)"
        >
          <span class="task-tab-dot" :class="task.status" />
          <span class="task-tab-title">
            {{ task.title || t('bot.event.task', [task.id]) }}
          </span>
          <span class="task-tab-percent">{{ task.progressPercent }}%</span>
        </button>
      </div>

      <div
        v-if="selectedTask"
        :key="selectedTask.id"
        class="task-dock-item"
        :class="[selectedTask.status, { exiting: exiting.has(selectedTask.id) }]"
        @animationend="onAnimationEnd(selectedTask.id, $event)"
      >
        <BotTaskCard :task-id="selectedTask.id" @open="emit('open', $event)" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.task-dock {
  display: flex;
  flex-shrink: 0;
  max-height: 48vh;
  padding: 6px var(--desk-chat-content-gutter) 2px;
  background: transparent;
}

.task-dock-inner {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  max-width: var(--desk-chat-width);
  min-height: 0;
  margin: 0 auto;
  overflow: auto;
}

.task-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 1px 1px 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.task-tabs::-webkit-scrollbar {
  display: none;
}

.task-tab {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  max-width: 240px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--desk-border-soft);
  border-radius: var(--desk-radius-pill);
  background: color-mix(in srgb, var(--desk-text) 4%, transparent);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    border-color var(--desk-motion-fast) var(--desk-motion-ease),
    box-shadow var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.task-tab:hover {
  border-color: var(--desk-border);
  background: color-mix(in srgb, var(--desk-text) 8%, transparent);
  color: var(--desk-text);
}

.task-tab:focus-visible {
  outline: none;
  box-shadow: var(--desk-focus-ring);
}

.task-tab.active {
  border-color: color-mix(in srgb, var(--desk-primary) 38%, var(--desk-border));
  background: var(--desk-primary-soft);
  box-shadow: var(--desk-shadow-soft);
  color: var(--desk-text);
  font-weight: 600;
}

.task-tab.active:hover {
  background: color-mix(in srgb, var(--desk-primary) 14%, transparent);
}

.task-tab-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--desk-text-tertiary);
}

.task-tab-dot.pending,
.task-tab-dot.running {
  background: var(--desk-warning);
}

.task-tab-dot.completed {
  background: var(--desk-success);
}

.task-tab-dot.failed {
  background: var(--desk-danger);
}

.task-tab-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-tab-percent {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: var(--desk-radius-pill);
  background: color-mix(in srgb, var(--desk-text) 6%, transparent);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
}

.task-tab.active .task-tab-percent {
  background: color-mix(in srgb, var(--desk-primary) 16%, transparent);
  color: var(--desk-primary);
}

.task-dock-item {
  min-width: 0;
  animation: bot-task-card-enter 0.24s ease-out;
}

/* 任务终态：缓慢闪烁 5 秒后消失 */
.task-dock-item.exiting {
  animation: bot-task-card-flash 1s ease-in-out 5;
}

/* 非当前标签的终态提示：文字与圆点缓慢闪烁 5 秒 */
.task-tab.exiting {
  animation: bot-task-card-flash 1s ease-in-out 5;
}

@keyframes bot-task-card-flash {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.42;
  }
}

@keyframes bot-task-card-enter {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
