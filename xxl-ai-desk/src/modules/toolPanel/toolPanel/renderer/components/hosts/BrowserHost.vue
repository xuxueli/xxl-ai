<script setup lang="ts">
/*
 * 浏览器宿主层（壳级常驻）：为 warm 会话承载 webview，并按工具面板锚点定位。
 *   - webview 常驻、不随会话切换与路由切换卸载，支持后台会话静默执行 Agent 动作；
 *   - 仅当前会话且浏览器工具可见时显示在面板区域，其余会话离屏保活。
 * @author xuxueli 2026-10-25
 */
import { computed, onBeforeUnmount, onMounted, watch, type ComponentPublicInstance } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@modules/common/renderer/api'
import { useChatStore } from '@modules/chat/renderer'
import { sessionKeyOf, useToolPanelStore } from '@modules/toolPanel/toolPanel/renderer'
import { useBrowserSessionStore } from '@modules/toolPanel/browser/renderer'
import { sectionOfPath } from '@renderer/shell/config/nav'
import {
  cancelBrowserActions,
  ensureBrowserSession,
  executeBrowserAction,
  openBrowserRequest
} from '@modules/toolPanel/browser/renderer'
import { BrowserAgentOverlay } from '@modules/toolPanel/browser/renderer'
import {
  captureStage,
  pinWarmSession,
  setSessionHost,
  warmSessions
} from '@modules/toolPanel/browser/renderer'

const chat = useChatStore()
const toolPanel = useToolPanelStore()
const browser = useBrowserSessionStore()
const route = useRoute()

/* 当前会话 key：真实会话 id；新建对话草稿态使用固定 key */
const currentKey = computed(() => sessionKeyOf(chat.currentId))

/* 固定当前会话：后台会话执行 Agent 动作时不淘汰当前可见 webview */
watch(
  currentKey,
  (key) => pinWarmSession(key),
  { immediate: true }
)

/* 是否对话页：离开对话页（扩展中心/设置）时宿主不应覆盖正文 */
const isChatPage = computed(() => sectionOfPath(route.path) === 'home')

/* 当前会话是否正在展示浏览器工具（决定宿主是否可见） */
const activeVisible = computed(() => {
  if (!isChatPage.value) {
    return false
  }
  const state = toolPanel.sliceOf(currentKey.value)
  return state.panel.visible && state.panel.activeTab === 'browser'
})

/* 浏览器面板激活态由壳级统一同步：多会话面板同时挂载时避免各自覆盖 */
watch(
  () => isChatPage.value && activeVisible.value,
  (active) => void api.browser.setPanelActive(active),
  { immediate: true }
)

/* 切回会话时重新纳入 warm 集合：面板保持挂载后，超限淘汰的浏览器需要再次重建 */
watch(
  [currentKey, activeVisible],
  ([key, visible]) => {
    if (visible && key) {
      ensureBrowserSession(key)
    }
  },
  { immediate: true }
)

/* 当前会话浏览器激活标签是否已有页面（无页面时展示面板空态） */
const activeTab = computed(() => {
  const state = browser.sessions[currentKey.value]
  if (!state) {
    return undefined
  }
  return state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0]
})
const activeHasPage = computed(() => activeTab.value?.hasPage === true)
const activeLoading = computed(
  () => activeVisible.value && activeHasPage.value && activeTab.value?.loading === true
)

/* 宿主样式：当前会话且浏览器可见时贴合面板锚点，其余离屏保活（尺寸沿用锚点，避免切换时重排） */
function hostStyle(sessionId: string): Record<string, string> {
  const stage = captureStage.value
  /* 截图舞台：临时移入窗口保证 guest 参与合成，默认透明不遮挡界面 */
  if (stage?.sessionId === sessionId) {
    return {
      top: `${stage.rect.top}px`,
      left: `${stage.rect.left}px`,
      width: `${stage.rect.width}px`,
      height: `${stage.rect.height}px`,
      visibility: 'visible',
      opacity: `${stage.opacity}`
    }
  }
  const rect = browser.anchor
  if (sessionId === currentKey.value && activeVisible.value && activeHasPage.value && rect) {
    return {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      visibility: 'visible'
    }
  }
  return {
    top: '-20000px',
    left: '-20000px',
    width: `${rect?.width ?? 1200}px`,
    height: `${rect?.height ?? 800}px`,
    visibility: 'hidden'
  }
}

/* 绑定会话宿主容器 */
function bindHost(sessionId: string, el: Element | ComponentPublicInstance | null): void {
  setSessionHost(sessionId, el instanceof HTMLElement ? el : null)
}

/* 已自动展开过浏览器的会话：仅首次打开网页时自动展开，用户关闭后不再反复弹出 */
const autoExpandedSessions = new Set<string>()

/* 会话是否已有历史页面（如重启恢复）：视为已完成首次展开，避免旧会话再次自动弹出 */
watch(
  currentKey,
  (key) => {
    if (autoExpandedSessions.has(key)) {
      return
    }
    const state = browser.sliceOf(key)
    if (state.tabs.some((tab) => tab.hasPage || tab.currentUrl)) {
      autoExpandedSessions.add(key)
    }
  },
  { immediate: true }
)

/* 消费当前会话的首次自动展开机会：每个会话仅返回一次 true */
function takeFirstBrowserOpen(key: string): boolean {
  if (autoExpandedSessions.has(key)) {
    return false
  }
  autoExpandedSessions.add(key)
  return true
}

/* 事件解绑 */
let offOpenTab: (() => void) | null = null
let offActionRequest: (() => void) | null = null
let offActionCancel: (() => void) | null = null

onMounted(() => {
  /* 页面 window.open：写入对应会话；仅会话首次打开网页时自动展开浏览器工具（Agent 导航走动作桥） */
  offOpenTab = api.browser.onOpenTab((request) => {
    const target = request.sessionId || currentKey.value
    const shouldExpand = target === currentKey.value && takeFirstBrowserOpen(target)
    openBrowserRequest(target, request.url, request.newTab)
    if (shouldExpand) {
      toolPanel.openTab(target, 'browser')
    }
  })
  /* Agent 页面动作：按会话路由，后台会话静默执行，不切换视图 */
  offActionRequest = api.browser.onActionRequest((request) => {
    const target = request.sessionId || currentKey.value
    /* 首次导航自动展开，便于观察 Agent 操作；用户关闭后不再反复弹出 */
    if (
      request.action.type === 'navigate' &&
      target === currentKey.value &&
      takeFirstBrowserOpen(target)
    ) {
      toolPanel.openTab(target, 'browser')
    }
    void executeBrowserAction(target, request.action).then((result) =>
      api.browser.respondAction(request.requestId, result)
    )
  })
  /* 会话终止：主进程通知取消该会话当前与排队的页面动作 */
  offActionCancel = api.browser.onActionCancel((request) => {
    cancelBrowserActions(request.sessionId || currentKey.value)
  })
})

onBeforeUnmount(() => {
  offOpenTab?.()
  offOpenTab = null
  offActionRequest?.()
  offActionRequest = null
  offActionCancel?.()
  offActionCancel = null
})
</script>

<template>
  <div class="browser-host-layer">
    <div
      v-for="sessionId in warmSessions"
      :key="sessionId"
      class="browser-host"
      :class="{ active: sessionId === currentKey && activeVisible && activeHasPage }"
      :style="hostStyle(sessionId)"
      :ref="(el) => bindHost(sessionId, el)"
    >
      <!-- 加载进度条：与面板内的条保持一致，覆盖在 webview 之上 -->
      <div v-if="sessionId === currentKey && activeLoading" class="host-load-bar"><span></span></div>
      <!-- Agent 动作可视化：光标、目标轮廓与动作条（仅当前会话可见时展示） -->
      <BrowserAgentOverlay
        v-if="sessionId === currentKey && activeVisible && activeHasPage"
        :session-id="sessionId"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
/* 宿主层：铺满视口但不拦截交互，具体宿主按锚点接管 */
.browser-host-layer {
  position: fixed;
  inset: 0;
  z-index: 20;
  pointer-events: none;
}

.browser-host {
  position: fixed;
  overflow: hidden;
  pointer-events: none;
  background: var(--desk-bg);
}

/* 当前会话可见时接管交互 */
.browser-host.active {
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

/* 加载进度条：顶部滑动指示，仅覆盖不占位 */
.host-load-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;
  z-index: 5;
}

.host-load-bar span {
  position: absolute;
  top: 0;
  left: 0;
  width: 40%;
  height: 100%;
  border-radius: var(--desk-radius-xs);
  background: var(--desk-primary);
  animation: host-load-slide 1.1s ease-in-out infinite;
}

@keyframes host-load-slide {
  0% {
    transform: translateX(-100%);
  }

  100% {
    transform: translateX(350%);
  }
}
</style>
