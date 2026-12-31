<script setup lang="ts">
/* 对话区：消息流与输入框（按会话隔离输入草稿与滚动位置） */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading } from '@element-plus/icons-vue'
import MessageItem from '@modules/chat/renderer/components/MessageItem.vue'
import ConversationRail from '@modules/chat/renderer/components/ConversationRail.vue'
import ChatSearchBox from '@modules/chat/renderer/components/ChatSearchBox.vue'
import ChatComposer from '@modules/chat/renderer/components/ChatComposer.vue'
import InteractionPanel from '@modules/chat/renderer/components/interaction/InteractionPanel.vue'
import ChatEmptyExtras from '@modules/chat/renderer/components/ChatEmptyExtras.vue'
import EmptyState from '@modules/chat/renderer/components/EmptyState.vue'
import { ComputerOverlay } from '@modules/plugin/computer/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { useChatStore } from '@modules/chat/renderer'
import { useProviderStore } from '@modules/settings/provider/renderer'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useChatUiStore } from '@modules/chat/renderer/store/ui'
import { DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import type { ResourcePermission, WorkspaceFile } from '@modules/chat/shared'

const props = defineProps<{
  /* 面板所属会话 id（0 为新建对话草稿） */
  sessionId: number
  /* 会话 key（真实会话 id 字符串或草稿 key） */
  sessionKey: string
  /* 是否为当前激活会话：仅激活面板展示输入区与交互 */
  active: boolean
  /* 会话所属项目根目录：用于解析 Markdown 相对图片路径 */
  projectRoot?: string
}>()

const router = useRouter()
const settings = useSettingsStore()
const chat = useChatStore()
const provider = useProviderStore()
const project = useProjectStore()
const agent = useAgentStore()
const chatUi = useChatUiStore()

/* 当前面板所属会话的消息列表 */
const messages = computed(() => chat.messagesOf(props.sessionId))
/* 当前面板所属会话的对话 UI 切片（草稿、附件、滚动位置） */
const chatUiState = computed(() => chatUi.sliceOf(props.sessionKey))
/* 输入草稿：经 store 写入，按会话持久化 */
const draft = computed({
  get: () => chatUiState.value.draft,
  set: (value: string) => chatUi.setDraft(props.sessionKey, value)
})
/* 待发送附件：经 store 写入，切换会话后保留 */
const attachments = computed({
  get: () => chatUiState.value.attachments,
  set: (value: WorkspaceFile[]) => chatUi.setAttachments(props.sessionKey, value)
})
/* 当前面板所属会话的待响应交互 */
const interaction = computed(() => chat.interactionOf(props.sessionId))
const interactionCount = computed(() => chat.interactionCountOf(props.sessionId))
/* 当前面板所属会话是否正在生成 */
const streaming = computed(() => chat.streamingOf(props.sessionId))

/* 自定义背景图样式：仅设置背景图时注入，未设置保持默认内容底色 */
const backgroundStyle = computed(() => {
  if (!settings.backgroundUrl) {
    return {}
  }
  return {
    '--desk-chat-bg-image': `url(${settings.backgroundUrl})`,
    '--desk-chat-bg-opacity': String(settings.settings.backgroundOpacity)
  }
})

/* 消息滚动容器、消息内容容器与输入框组件引用 */
const scrollRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const composerRef = ref()

/* 是否有消息、是否具备对话条件（存在启用的供应商） */
const hasMessages = computed(() => messages.value.length > 0)
const canChat = computed(() => provider.enabledProviders.length > 0)
/* 会话载入中：启动恢复或消息加载期间保持加载态，避免闪出「新建对话」空态 */
const loadingMessages = computed(
  () => (chat.loadingOf(props.sessionId) || chat.bootstrapping) && !hasMessages.value
)

let scrollFrame = 0
/* 是否贴近底部：用户上翻阅读时不再强制吸底（避免打断查看思考内容/回翻） */
const nearBottom = ref(true)
/* 是否正在恢复会话滚动位置：恢复期间不自动吸底 */
const restoring = ref(false)

/* 滚动位置写回节流：滚动期间不触发全量持久化调度 */
let scrollWriteTimer: ReturnType<typeof setTimeout> | null = null

/* 写入当前会话滚动位置（节流后执行） */
function flushScrollTop(): void {
  if (scrollWriteTimer) {
    clearTimeout(scrollWriteTimer)
    scrollWriteTimer = null
  }
  if (scrollRef.value) {
    chatUi.setScrollTop(props.sessionKey, scrollRef.value.scrollTop)
  }
}

/* 用户滚动：立即更新 nearBottom，滚动位置按 200ms 节流写回 */
function handleScroll(): void {
  const el = scrollRef.value
  if (!el) {
    return
  }
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  if (scrollWriteTimer) {
    return
  }
  scrollWriteTimer = setTimeout(() => {
    scrollWriteTimer = null
    flushScrollTop()
  }, 200)
}

/* 滚动到底部：合并到下一动画帧执行；非强制且用户已上翻时不吸底 */
function scrollToBottom(force = false): void {
  if (restoring.value || (!force && !nearBottom.value)) {
    return
  }
  if (scrollFrame) {
    return
  }
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    if (scrollRef.value) {
      scrollRef.value.scrollTop = scrollRef.value.scrollHeight
    }
  })
}

/* 点击「回到底部」：恢复吸底并跳到底部 */
function goBottom(): void {
  nearBottom.value = true
  scrollToBottom(true)
}

/* 恢复当前会话的滚动位置：无记录时定位到底部 */
function restoreScroll(): void {
  const el = scrollRef.value
  if (!el) {
    return
  }
  const top = chatUiState.value.scrollTop
  if (top !== null) {
    el.scrollTop = top
    nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    return
  }
  nearBottom.value = true
  el.scrollTop = el.scrollHeight
}

/* 恢复滚动：等待消息渲染完成后执行，期间抑制自动吸底 */
async function restoreScrollAfterRender(): Promise<void> {
  restoring.value = true
  await nextTick()
  restoreScroll()
  restoring.value = false
}

/* 内容尺寸变化观察：贴近底部时吸底，否则下一帧校准 nearBottom */
let contentObserver: ResizeObserver | null = null
let syncFrame = 0
function observeContent(el: HTMLElement | null): void {
  contentObserver?.disconnect()
  contentObserver = null
  if (!el) {
    return
  }
  contentObserver = new ResizeObserver(() => {
    if (nearBottom.value) {
      if (props.active) {
        scrollToBottom()
      }
    } else if (!syncFrame) {
      syncFrame = requestAnimationFrame(() => {
        syncFrame = 0
        handleScroll()
      })
    }
  })
  contentObserver.observe(el)
}
watch(contentRef, (el) => observeContent(el), { immediate: true })

/* 新消息（用户提问 / 新增回复）：仅当前激活面板强制吸底 */
watch(
  () => messages.value.length,
  () => {
    if (props.active) {
      scrollToBottom(true)
    }
  }
)

/* 挂载：确保对话 UI 状态已创建，并恢复本会话滚动位置 */
onMounted(() => {
  chatUi.ensure(props.sessionKey)
  chat.markSessionOpen(props.sessionId, true)
  void restoreScrollAfterRender()
})

/* 激活 / 隐藏切换：隐藏时记录滚动位置；切回时若原本贴近底部则跟随到底 */
watch(
  () => props.active,
  (active) => {
    if (!active) {
      flushScrollTop()
      return
    }
    void nextTick(() => {
      const el = scrollRef.value
      if (!el) {
        return
      }
      if (nearBottom.value) {
        el.scrollTop = el.scrollHeight
      } else {
        nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      }
    })
  }
)

/* 消息加载完成：再次校正滚动位置（覆盖异步加载与流式还原） */
watch(
  () => chat.loadingOf(props.sessionId),
  (loading, previous) => {
    if (props.active && previous && !loading) {
      void restoreScrollAfterRender()
    }
  }
)

/* 卸载前记录滚动位置并登记会话不再挂载（消息缓存由 store 视生成状态回收） */
onBeforeUnmount(() => {
  flushScrollTop()
  contentObserver?.disconnect()
  contentObserver = null
  if (syncFrame) {
    cancelAnimationFrame(syncFrame)
    syncFrame = 0
  }
  chat.markSessionOpen(props.sessionId, false)
  chat.releaseMessages(props.sessionId)
})

/* 发送消息：校验模型与项目后交给会话 store 发起生成 */
async function onSend(
  text: string,
  resourcePermission?: ResourcePermission,
  attachments: WorkspaceFile[] = []
): Promise<void> {
  if (!canChat.value) {
    ElMessage.warning(t('chat.noModel'))
    router.push('/settings')
    return
  }
  /* 强要求：新建对话必须先选择项目与 Agent */
  if (!props.sessionId && !project.currentId) {
    ElMessage.warning(t('project.needProject'))
    return
  }
  if (!props.sessionId && !agent.currentId) {
    ElMessage.warning(t('agent.needAgent'))
    return
  }
  await chat.submit(text, resourcePermission, attachments)
}

/* 编辑用户消息：回填输入框并聚焦 */
function onEditMessage(content: string): void {
  composerRef.value?.editText(content)
}

/* 删除当前消息：同步删除存储与前端渲染，保持一致 */
async function onRemoveMessage(message: { id: number }): Promise<void> {
  /* 生成中删除消息会失去本轮上下文：先停止生成，避免误删答案 */
  if (streaming.value) {
    ElMessage.warning(t('chat.deleteMessageRunning'))
    return
  }
  try {
    await ElMessageBox.confirm(t('chat.deleteMessageConfirm'), t('chat.deleteMessage'), {
      type: 'warning',
      confirmButtonType: 'danger',
      confirmButtonText: t('common.delete'),
      cancelButtonText: t('common.cancel')
    })
  } catch {
    /* 取消 */
    return
  }
  try {
    await chat.removeMessages([message.id])
    ElMessage.success(t('common.deleted'))
  } catch (error) {
    ElMessage.error(t('common.deleteFailed', [(error as Error).message]))
  }
}
</script>

<template>
  <div
    class="chat-content"
    :class="{ empty: !hasMessages && !loadingMessages }"
    :style="backgroundStyle"
  >
    <div v-if="loadingMessages" class="chat-body loading">
      <el-icon class="spin"><Loading /></el-icon>
    </div>
    <div v-else-if="!hasMessages" class="chat-body empty">
      <EmptyState />
    </div>
    <div v-else class="chat-body-wrap">
      <div ref="scrollRef" class="chat-body" @scroll="handleScroll">
        <div class="chat-inner" ref="contentRef">
          <MessageItem
            v-for="message in messages"
            :key="message.id"
            :message="message"
            :base-dir="props.projectRoot"
            :active="props.active"
            :session-id="props.sessionId"
            :data-message-id="message.id"
            @edit="onEditMessage"
            @remove="onRemoveMessage(message)"
          />
        </div>
      </div>
      <!-- 轮次导航轨：悬停预览、点击 / 拖动按轮次跳转 -->
      <ConversationRail :messages="messages" :scroll-el="scrollRef" :active="props.active" />
    </div>

    <!-- 输入框区：仅当前激活会话展示，避免后台面板误操作；上翻时悬浮「回到底部」 -->
    <div v-if="props.active" class="chat-footer">
      <DeskTooltip v-if="hasMessages && !nearBottom" :content="t('chat.scrollToBottom')" placement="top">
        <button class="scroll-to-bottom" @click="goBottom">
          <el-icon><ArrowDown /></el-icon>
        </button>
      </DeskTooltip>

      <!-- 人机交互占用输入框位置：仅展示当前会话的待响应请求，切换到其它会话即恢复输入 -->
      <InteractionPanel
        v-if="interaction"
        :prompt="interaction"
        :queued="interactionCount"
        @respond="chat.respondInteraction"
      />
      <ChatComposer
        v-else
        ref="composerRef"
        v-model:draft="draft"
        v-model:attachments="attachments"
        :streaming="streaming"
        :disabled="!canChat"
        @submit="onSend"
        @stop="chat.abort"
      />
    </div>

    <!-- 空态：项目与 Agent 选择（仅当前会话） -->
    <ChatEmptyExtras v-if="props.active && !hasMessages && !loadingMessages" />

    <!-- 会话内搜索：⌘/Ctrl+F 唤起，右上角浮动 -->
    <ChatSearchBox :messages="messages" :container="scrollRef" :active="props.active" />

    <!-- 电脑操控状态浮层：会话区域右上角，仅当前会话操控桌面时展示 -->
    <ComputerOverlay :session-id="props.sessionId" />
  </div>
</template>

<style scoped lang="scss">
.chat-content {
  position: relative;
  /* 独立层叠上下文：背景图伪元素置于内容之下、容器底色之上 */
  isolation: isolate;
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--desk-surface-content);
}

/* 自定义背景图：仅覆盖对话内容区，不拦截交互 */
.chat-content::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: var(--desk-chat-bg-image, none);
  background-size: cover;
  background-position: center;
  opacity: var(--desk-chat-bg-opacity, 0.25);
  pointer-events: none;
}

/* 空态：标题/项目选择、输入框与示例作为一组整体垂直居中（整体略上移） */
.chat-content.empty {
  justify-content: center;
  padding-bottom: 10vh;
}

/* 消息滚动区容器：为轮次导航轨提供定位上下文 */
.chat-body-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
}

.chat-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 24px var(--desk-chat-gutter);
  /* 两侧对称预留滚动条空间：出现/消失时内容列中心不偏移，与输入框保持同宽 */
  scrollbar-gutter: stable both-edges;
}

/* 空态体：仅占内容高度，便于与输入框整体居中 */
.chat-body.empty {
  flex: 0 0 auto;
  display: flex;
  padding: 0;
}

/* 会话载入中：居中转圈，避免闪出空态 */
.chat-body.loading {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-icon-md);
}

.chat-body.loading .spin {
  animation: chat-loading-spin 1s linear infinite;
}

@keyframes chat-loading-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 输入框区：作为按钮的定位容器，按钮始终悬浮在输入框上方 */
.chat-footer {
  position: relative;
  flex-shrink: 0;
}

/* 回到底部按钮：贴内容列右边界，与输入框间隔 16px，不遮挡输入内容 */
.scroll-to-bottom {
  position: absolute;
  right: max(var(--desk-chat-content-gutter), calc((100% - var(--desk-chat-width)) / 2));
  bottom: calc(100% + 4px);
  z-index: 10;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--desk-border);
  border-radius: 50%;
  background: var(--desk-bg-elevated);
  color: var(--desk-text-secondary);
  cursor: pointer;
  box-shadow: var(--desk-shadow);
  animation: scroll-bottom-in 0.25s ease;
  transition:
    color var(--desk-motion-fast) var(--desk-motion-ease),
    border-color var(--desk-motion-fast) var(--desk-motion-ease);
}

.scroll-to-bottom:hover {
  color: var(--desk-text);
  border-color: var(--desk-text-tertiary);
}

@keyframes scroll-bottom-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 会话内容列：整体居中并限制最大宽度；容器变窄时同步收窄 */
.chat-inner {
  width: 100%;
  max-width: var(--desk-chat-width);
  margin: 0 auto;
}
</style>
