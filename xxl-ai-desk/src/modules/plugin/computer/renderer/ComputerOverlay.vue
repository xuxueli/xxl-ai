<script setup lang="ts">
/*
 * 电脑操控状态浮层：会话区域右上角展示当前会话的桌面操控状态与停止按钮。
 *   - 状态由主进程推送（活跃会话集合 + 急停快捷键提示），渲染层不持有业务状态；
 *   - 浮层在会话 DOM 内渲染，随应用窗口层级自然隐藏，不会穿透覆盖其它软件。
 *
 * @author xuxueli 2027-01-01
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import type { ComputerOverlayState } from '../shared'

const props = defineProps<{
  /* 所属会话 id（草稿为 0，不展示） */
  sessionId: number
}>()

/* 主进程推送的浮动状态 */
const state = ref<ComputerOverlayState>({ sessions: [], shortcut: '' })

/* 当前会话是否正在操控桌面 */
const visible = computed(
  () => props.sessionId > 0 && state.value.sessions.includes(props.sessionId)
)

/* 取消订阅函数 */
let unsubscribe: (() => void) | null = null

/* 停止当前全部桌面操控 */
async function stop(): Promise<void> {
  await api.computer.stopOverlay()
}

onMounted(() => {
  unsubscribe = api.computer.onOverlayState((next) => {
    state.value = next
  })
  void api.computer.getOverlayState().then((next) => {
    state.value = next
  })
})

onBeforeUnmount(() => {
  unsubscribe?.()
  unsubscribe = null
})
</script>

<template>
  <div v-if="visible" class="computer-overlay">
    <span class="dot" />
    <span class="title">{{ t('computer.overlay.title') }}</span>
    <button type="button" class="stop" @click="stop">{{ t('computer.overlay.stop') }}</button>
    <span class="hint">
      {{
        state.shortcut
          ? t('computer.overlay.shortcut', [state.shortcut])
          : t('computer.overlay.shortcutEmpty')
      }}
    </span>
  </div>
</template>

<style scoped lang="scss">
.computer-overlay {
  position: absolute;
  top: 12px;
  right: 16px;
  z-index: 21;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100% - 32px);
  height: 32px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--desk-tooltip-border);
  border-radius: var(--desk-radius-pill);
  background: var(--desk-tooltip-bg);
  box-shadow: var(--desk-tooltip-shadow);
  color: var(--desk-tooltip-text);
  font-size: var(--desk-font-sm);
  box-sizing: border-box;
  user-select: none;
}

.dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-danger);
  animation: computer-overlay-pulse 1.4s ease-in-out infinite;
}

@keyframes computer-overlay-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}

.title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stop {
  flex: 0 0 auto;
  padding: 2px 10px;
  border: none;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-btn-danger-bg);
  color: var(--desk-btn-danger-text);
  font-size: var(--desk-font-xs);
  font-weight: 600;
  cursor: pointer;
}

.stop:hover {
  background: var(--desk-btn-danger-bg-hover);
}

.hint {
  flex: 0 0 auto;
  color: color-mix(in srgb, var(--desk-tooltip-text) 65%, transparent);
  font-size: var(--desk-font-xs);
  white-space: nowrap;
}
</style>
