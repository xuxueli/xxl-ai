<!--
  AgentChat（Agent 公开对话页）
  免登录访问：左侧维护多个对话，右侧对话正文（SSE 流式）
-->
<template>
  <div class="agent-chat-page" :class="{ 'theme-dark': chatThemeDark, 'tool-open': toolPanelVisible }">
    <!-- 移动端遮罩：会话面板以覆盖抽屉展开时显示，点击关闭 -->
    <div v-if="isMobile && !collapsed && !toolPanelVisible" class="session-mask" @click="closeMobilePanel" />
    <!-- 左侧：会话列表 -->
    <ChatSessionPanel
      :agent="agent"
      :sessions="sessionList"
      :current-session-id="currentSessionId"
      :loading="sessionLoading"
      :collapsed="collapsed"
      :visitor-id="visitorId"
      :dark="chatThemeDark"
      :fullscreen="isFullscreen"
      :schedule-active="scheduleView"
      @refresh="handleRefresh"
      @create="handleNewChat"
      @select="selectSession"
      @rename="renameSession"
      @delete="deleteSession"
      @visitor-command="handleVisitorCommand"
      @toggle-theme="toggleChatTheme"
      @toggle-fullscreen="toggleFullscreen"
      @open-schedule="openSchedule"
      @open-help="openHelp"
    />

    <!-- 右侧：顶部栏 + 对话正文 / 工具面板 -->
    <div class="chat-workspace">
      <ChatHeader
        :collapsed="collapsed"
        :agent-name="agent?.name || 'Agent'"
        :intro="agent?.intro || ''"
        :tool-panel-visible="toolPanelVisible"
        @toggle-panel="togglePanel"
        @toggle-tool-panel="toggleToolPanel"
        @create="handleNewChat"
      />

      <div class="chat-workspace-body">
        <PublicSchedulePanel
          v-if="scheduleView"
          :uuid="uuid"
          :visitor-id="visitorId"
          @open-session="openTaskSession"
        />
        <main v-else class="chat-panel">
          <div class="chat-main">
            <div class="chat-body" :class="{ 'has-floating-input': !!currentSessionId }" ref="chatBodyRef" @scroll="handleScroll">
              <div v-if="currentSessionId" ref="chatContentRef" class="chat-messages">
                <ChatMessageItem
                  v-for="(msg, index) in messages"
                  :key="index"
                  :message="msg"
                  :file-link-base="fileLinkBase"
                  :download-url="fileDownloadUrl"
                  :load-events="loadMessageEvents"
                  @copy="copyMessage(msg)"
                  @delete="removeMessage(msg)"
                  @edit="editMessage(msg)"
                />
              </div>
              <!-- 新建对话：中间区域展示输入框，输入 + 发送后才生成对话 -->
              <div v-else-if="newChat" class="chat-new">
                <div class="chat-new-inner">
                  <div class="chat-new-title">{{ agent?.name || 'Agent' }}</div>
                  <div v-if="agent?.intro" class="chat-new-sub">{{ agent.intro }}</div>
                  <ChatComposer
                    ref="newChatInputRef"
                    v-model="inputText"
                    variant="new"
                    :attachments="attachments"
                    :generating="generating"
                    :busy="busy"
                    :uploading="uploading"
                    :download-url="fileDownloadUrl"
                    @send="handleSend"
                    @upload="triggerFileUpload"
                    @remove-attachment="removeAttachment"
                  />
                </div>
              </div>
              <el-empty v-else :description="t('business.chat.selectSession')" :image-size="80" />
            </div>
            <!-- 轮次导航轨：悬停预览、点击 / 拖动按轮次跳转 -->
            <ConversationRail v-if="currentSessionId" :messages="messages" :scroll-el="chatBodyRef" :format-time="timeText" />
          </div>
          <!-- 底部浮动输入区：按钮与输入框同容器，间隔不随输入框高度变化 -->
          <div v-if="currentSessionId" class="chat-footer">
            <!-- 回到底部按钮：用户上翻阅读时显示，点击平滑吸底并恢复自动跟随 -->
            <button
              v-if="!nearBottom"
              class="scroll-to-bottom"
              :title="t('business.chat.scrollToBottom')"
              @click="goBottom"
            >
              <el-icon><ArrowDown /></el-icon>
            </button>
            <ChatComposer
              ref="chatInputRef"
              v-model="inputText"
              variant="docked"
              :attachments="attachments"
              :queue="currentQueue"
              :generating="generating"
              :busy="busy"
              :uploading="uploading"
              :download-url="fileDownloadUrl"
              @send="handleSend"
              @stop="handleStop"
              @upload="triggerFileUpload"
              @remove-attachment="removeAttachment"
              @remove-queue="removeQueuedMessage"
            />
          </div>
        </main>

        <!-- 工具面板：与对话 / 定时任务视图并列，独立开关 -->
        <ChatToolPanel
          v-if="toolPanelVisible"
          :uuid="uuid"
          :visitor-id="visitorId"
          :session-id="currentSessionId"
          :refresh-token="fileRefreshToken"
        />
      </div>
    </div>

    <!-- 访客信息 / 帮助中心弹框 -->
    <ChatInfoDialogs
      v-model:visitorVisible="visitorDialogVisible"
      v-model:helpVisible="helpDialogVisible"
      :visitor-id="visitorId"
    />

    <!-- 会话附件选择：支持多选，选择后立即上传到工作区 tmp -->
    <input
      ref="fileInputRef"
      class="file-input"
      type="file"
      multiple
      :accept="UPLOAD_ACCEPT"
      @change="handleFileChange"
    />
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { useRoute, useRouter } from 'vue-router'
import { chatApi } from '../api'
import { useChatStream } from '../composables/useChatStream'
import { useChatTheme } from '../composables/useChatTheme'
import { useChatAttachments } from '../composables/useChatAttachments'
import { useChatDraft } from '../composables/useChatDraft'
import { useChatScroll } from '../composables/useChatScroll'
import { useChatPanels } from '../composables/useChatPanels'
import { useTouchGestureGuard } from '../composables/useTouchGestureGuard'
import { useMessageQueue } from '../composables/useMessageQueue'
import { useSessionReconcile } from '../composables/useSessionReconcile'
import { useSessionStatusRefresh } from '../composables/useSessionStatusRefresh'
import { UPLOAD_ACCEPT } from '@/utils/fileTypes'
import ConversationRail from '../components/ConversationRail.vue'
import ChatSessionPanel from '../components/ChatSessionPanel.vue'
import ChatHeader from '../components/ChatHeader.vue'
import ChatComposer from '../components/ChatComposer.vue'
import ChatMessageItem from '../components/ChatMessageItem.vue'
import ChatInfoDialogs from '../components/ChatInfoDialogs.vue'
import ChatToolPanel from '../components/toolPanel/ChatToolPanel.vue'
import PublicSchedulePanel from '@/modules/business/schedule/components/PublicSchedulePanel.vue'
import type { AgentChatInfo, ChatMessage } from '../types'
import type { Session, SessionAttachment, SessionMessage } from '@/modules/business/session/types'
import { appendContent, appendNotice, applyThinking, applyTool, buildMessageSteps, resetLiveTurn } from '../utils/turnSteps'
import { formatMessageTime, parseTimeValue } from '../utils/time'
import type { ChatStreamHandlers } from '../composables/useChatStream'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'
import { useFullscreen } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const { sendMessage, resumeMessage, stopMessage, reconnect } = useChatStream()

/** 公开页主题：与管理端隔离，页面内可切换深浅色 */
const { dark: chatThemeDark, toggleMode: toggleChatTheme } = useChatTheme()

const route = useRoute()
const router = useRouter()

/** 浏览器全屏状态与切换（vueuse） */
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()

const uuid = ref<string>(String(route.params.uuid || ''))
const visitorId = ref<string>('')
const visitorDialogVisible = ref(false)
const helpDialogVisible = ref(false)
const agent = ref<AgentChatInfo>()

const sessionList = ref<Session[]>([])
const sessionLoading = ref(false)
const currentSessionId = ref<number | undefined>(undefined)
/** 对话消息（执行过程片段 + 轮次时间，供时间线渲染） */
const messages = ref<ChatMessage[]>([])
const inputText = ref('')
/** 待发送附件（上传到当前 Agent×访客工作区 tmp） */
const fileInputRef = ref<HTMLInputElement>()
const { attachments, uploading, addFiles, removeAttachment, clearAttachments } = useChatAttachments(
  () => uuid.value,
  () => visitorId.value
)
/** 上传 / 工作区变化后递增，通知文件树刷新 */
const fileRefreshToken = ref(0)
/** 输入草稿按会话隔离：切换会话时保存旧草稿、载入目标草稿并清空附件 */
useChatDraft({ currentSessionId, inputText, clearAttachments })

/** 工作区文件地址前缀：用于把助手 Markdown 中的固定前缀地址渲染为文件卡片 */
const fileLinkBase = computed(() => {
  if (!uuid.value || !visitorId.value) return ''
  return chatApi.workspaceFileBase(uuid.value, visitorId.value)
})

/** 单个附件下载地址 */
function fileDownloadUrl(file: SessionAttachment): string {
  return chatApi.workspaceFileUrl(uuid.value, visitorId.value, file.path)
}
/** 仅在「创建会话 / 建立流」的短暂窗口置位，之后由消息状态派生忙碌态 */
const submitting = ref(false)
/** 当前前台流标识：离开会话时失效，避免旧流回调影响新视图 */
let activeToken = 0
const chatBodyRef = ref<HTMLElement>()
/** 消息内容容器：尺寸变化驱动自动吸底校准 */
const chatContentRef = ref<HTMLElement>()
/** 当前会话是否存在生成中消息（唯一忙碌判定依据） */
const generating = computed(() => messages.value.some((msg) => msg.pending))
/** 输入区忙碌：建立流中或当前会话生成中 */
const busy = computed(() => submitting.value || generating.value)

/** 生成中兜底对账：SSE 终态丢失时以数据库为准收敛（回读消息与状态判断由页面注入） */
const { reconcileTimers, startReconcile, stopReconcile } = useSessionReconcile({
  currentToken: () => activeToken,
  // 使当前前台流失效：token 自增（旧流回调不再影响视图）并停止读流
  invalidateStream: () => {
    activeToken++
    stopMessage()
  },
  fetchMessages: async (sessionId) => (await chatApi.listMsg(sessionId)).data,
  // 终态消息仅在当前会话时替换列表并吸底
  applyTerminalMessages: async (sessionId, list) => {
    if (currentSessionId.value !== sessionId) return
    messages.value = list.map(toChatMessage)
    await followBottom()
  },
  resolveSessionStatus: sessionStatusOf,
  sessionList,
  syncStatusRefresh: () => syncStatusRefresh(),
  onReconciled: (sessionId) => void drainQueue(sessionId)
})

/** 会话列表轮询：同步状态点、发现定时任务新增会话，并通知当前会话刷新 */
const { statusRefreshDisposed, applySessionStatus, syncStatusRefresh, stopStatusRefresh } = useSessionStatusRefresh({
  sessionList,
  isReconciling: (sessionId) => reconcileTimers.has(sessionId),
  // 无访客标识时不回读，返回 null 跳过合并
  fetchSessions: async () => (visitorId.value ? (await chatApi.listSession(uuid.value, visitorId.value)).data : null),
  onSessionActivity: (sessionId) => void handleSessionActivity(sessionId)
})

/** 发送队列：按会话维护待发送消息（纯状态操作，发送编排留在页面） */
const { currentQueue, drainingSessions, enqueueMessage, shiftQueuedMessage, removeQueuedMessage, clearQueue } =
  useMessageQueue(currentSessionId)
/** 新建对话状态：未建会话，中间区域展示输入框 */
const newChat = ref(false)
/** 用户端视图：对话 / 定时任务 */
const scheduleView = ref(false)
const newChatInputRef = ref<InstanceType<typeof ChatComposer>>()
/** 底部输入框（编辑用户消息时回填并聚焦） */
const chatInputRef = ref<InstanceType<typeof ChatComposer>>()
/** 响应式布局、滚动与手势防护 */
const { isMobile, collapsed, toolPanelVisible, closeMobilePanel, togglePanel, toggleToolPanel } = useChatPanels()
const { nearBottom, saveScrollPosition, restoreScrollPosition, handleScroll, goBottom, followBottom, jumpToBottom, pinBottomAfterAssets } =
  useChatScroll(chatBodyRef, chatContentRef)
useTouchGestureGuard()

// ---------------------- 初始化逻辑 ----------------------

/**
 * 生成访客标识（服务端签发，浏览器维度 localStorage 持久化）
 */
async function ensureVisitorId() {
  let id = localStorage.getItem('xxl-ai-agent-visitor')
  if (!id) {
    const res = await chatApi.createVisitor()
    id = res.data
    localStorage.setItem('xxl-ai-agent-visitor', id)
  }
  visitorId.value = id
}

/** 初始化：加载 Agent 元信息 + 对话列表；带对话参数则定位单个对话，否则默认展示新建对话内容 */
async function init() {
  try {
    const res = await chatApi.loadAgentInfo(uuid.value)
    agent.value = res.data
    document.title = agent.value?.name || 'Agent'
  } catch (e) {
    agent.value = undefined
    return
  }
  try {
    await ensureVisitorId()
  } catch {
    return
  }
  await loadSessionList()
  // 刷新后按 URL 恢复定时任务视图
  const viewParam = Array.isArray(route.query.view) ? route.query.view[0] : route.query.view
  if (viewParam === 'schedule') {
    scheduleView.value = true
    return
  }
  // 定位指定对话：优先路径参数 /chat/:uuid/:session，其次查询参数 /chat/:uuid?sessionId=；合法则自动切换，否则默认进入新建对话内容
  const sessionParam = Array.isArray(route.params.session) ? route.params.session[0] : (route.params.session as string | undefined)
  const queryParam = Array.isArray(route.query.sessionId) ? route.query.sessionId[0] : (route.query.sessionId as string | undefined)
  const targetSessionId = Number(sessionParam ?? queryParam)
  if (Number.isInteger(targetSessionId) && targetSessionId > 0 && sessionList.value.some((c) => c.id === targetSessionId)) {
    void selectSession(targetSessionId)
  } else {
    newChat.value = true
  }
}

/** 加载对话列表 */
async function loadSessionList() {
  sessionLoading.value = true
  try {
    const res = await chatApi.listSession(uuid.value, visitorId.value)
    sessionList.value = res.data
  } finally {
    sessionLoading.value = false
    syncStatusRefresh()
  }
}

// ---------------------- 对话操作 ----------------------

/** 打开用户端定时任务视图 */
function openSchedule() {
  closeMobilePanel()
  scheduleView.value = true
  syncUrlSchedule()
}

/** 从任务日志打开任务会话 */
async function openTaskSession(sessionId: number) {
  scheduleView.value = false
  await loadSessionList()
  if (currentSessionId.value !== sessionId) {
    await selectSession(sessionId)
  } else {
    syncUrlSessionId(sessionId)
  }
}

/** 新建对话：不立即建会话，进入新建状态并聚焦输入框，输入+发送后才生成对话 */
function handleNewChat() {
  const fromSchedule = scheduleView.value
  scheduleView.value = false
  closeMobilePanel()
  // 已在新建对话状态：提示并聚焦，不重复进入
  if (newChat.value && !currentSessionId.value) {
    syncUrlSessionId()
    if (!fromSchedule) {
      modal.msgWarning(t('business.chat.newChatAlready'))
    }
    newChatInputRef.value?.focus()
    return
  }
  // 离开当前会话：断开前台流（后端继续生成，返回时续传）
  detachStream()
  saveScrollPosition(currentSessionId.value)
  currentSessionId.value = undefined
  messages.value = []
  newChat.value = true
  syncUrlSessionId()
  nextTick(() => newChatInputRef.value?.focus())
}

/** 右上角 Agent 名称区域点击：整体刷新页面 */
function handleRefresh() {
  window.location.reload()
}

/** 打开文件选择框 */
function triggerFileUpload() {
  if (!visitorId.value) {
    modal.msgWarning(t('business.chat.toolPanel.needVisitor'))
    return
  }
  fileInputRef.value?.click()
}

/** 选择文件后上传，并通知文件树刷新 */
async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return
  await addFiles(files)
  fileRefreshToken.value++
}

/** 断开当前前台流：后端生成不受影响，返回会话时按消息状态续传 */
function detachStream() {
  if (!submitting.value && !generating.value) return
  // 离开前把当前会话的运行状态快照到列表，供非当前会话展示
  const sessionId = currentSessionId.value
  if (sessionId) {
    const session = sessionList.value.find((item) => item.id === sessionId)
    if (session) session.status = generating.value ? 'running' : 'idle'
  }
  stopMessage()
  stopReconcile()
  // 递增而非归零：旧流与后续新流的 token 永不复用
  activeToken++
  submitting.value = false
}

/** 消息终态 → 会话状态（兜底对账 / 进入会话时校准） */
function sessionStatusOf(status?: SessionMessage['status']): Session['status'] {
  if (status === 'running') return 'running'
  if (status === 'error') return 'failed'
  if (status === 'aborted') return 'aborted'
  if (status === 'completed' || status === 'success' || status === 'truncated') return 'completed'
  return undefined
}

/** 同步 URL 中的 sessionId 查询参数（点击对话/新建对话/发送时体现当前会话） */
function syncUrlSessionId(sessionId?: number) {
  router.replace({ path: `/chat/${uuid.value}`, query: sessionId ? { sessionId: String(sessionId) } : {} })
}

/** 同步 URL 中的定时任务视图参数（刷新后停留在定时任务页面） */
function syncUrlSchedule() {
  router.replace({ path: `/chat/${uuid.value}`, query: { view: 'schedule' } })
}

/** 选中对话：加载消息 */
async function selectSession(sessionId: number) {
  scheduleView.value = false
  // 移动端选中会话后收起面板，露出正文
  closeMobilePanel()
  // 点击当前对话：无需重复加载/续传
  if (sessionId === currentSessionId.value) {
    syncUrlSessionId(sessionId)
    return
  }
  // 切换会话：断开上一个会话的前台流（后端继续生成，返回时续传）
  detachStream()
  saveScrollPosition(currentSessionId.value)
  currentSessionId.value = sessionId
  newChat.value = false
  syncUrlSessionId(sessionId)
  messages.value = []
  await loadMessages(sessionId)
  // 进入会话时按已落库消息校准状态：后台已完成但列表快照仍是运行中的情况在此收敛
  const lastAssistant = [...messages.value].reverse().find((msg) => msg.role === 'assistant')
  const session = sessionList.value.find((item) => item.id === sessionId)
  const sessionStatus = sessionStatusOf(lastAssistant?.status)
  if (session && sessionStatus) session.status = sessionStatus
  syncStatusRefresh()
  // 进入会话（含刷新）：有历史位置则恢复，否则定位到底部；图片等资源加载完成后再校准
  await restoreScrollPosition(sessionId)
  pinBottomAfterAssets()
  // 存在生成中的助手消息（如刷新页面/切换对话后）：自动断点续传
  const pending = messages.value.find((m) => m.role === 'assistant' && m.status === 'running' && m.id != null)
  if (pending) {
    void resumeGenerating(pending)
  } else {
    // 会话空闲：若存在历史发送队列，继续自动发送
    void drainQueue(sessionId)
  }
}

/** 拉取会话消息：按落库状态还原执行过程片段与轮次时间 */
async function loadMessages(sessionId: number) {
  const res = await chatApi.listMsg(sessionId)
  messages.value = res.data.map(toChatMessage)
}

/** 会话消息 → 渲染消息：进入会话只加载正文，执行过程展开时再异步补载事件 */
function toChatMessage(msg: SessionMessage): ChatMessage {
  const running = msg.status === 'running'
  return {
    id: msg.id,
    sessionId: msg.sessionId,
    parentMessageId: msg.parentMessageId,
    role: msg.role,
    status: msg.status,
    content: msg.content,
    attachments: msg.attachments ?? [],
    error: msg.error,
    steps: [],
    addTime: msg.addTime,
    updateTime: msg.updateTime,
    pending: running,
    startedAt: parseTimeValue(msg.startedAt ?? msg.addTime),
    endedAt: running ? undefined : parseTimeValue(msg.endedAt ?? msg.updateTime),
    record: msg,
    processLoaded: false,
    processLoading: false
  }
}

/** 按消息异步加载执行事件：展开会话过程时调用，只补载该条消息的步骤数据 */
async function loadMessageEvents(msg: ChatMessage): Promise<void> {
  const sessionId = msg.sessionId ?? currentSessionId.value
  if (!sessionId || msg.id == null || msg.processLoaded || msg.processLoading) return
  const list = messages.value
  msg.processLoading = true
  try {
    const res = await chatApi.listMsgEvents(sessionId, msg.id)
    /* 请求期间已切换会话：丢弃旧消息结果，避免串写 */
    if (messages.value !== list || !msg.record) return
    msg.steps = buildMessageSteps(msg.record, res.data ?? [])
    msg.processLoaded = true
  } catch (e) {
    if (messages.value === list) {
      modal.msgError(t('business.chat.loadProcessFailed', [(e as Error).message]))
    }
  } finally {
    if (messages.value === list) {
      msg.processLoading = false
    }
  }
}

/**
 * 服务端会话产生新活动（定时任务复用会话触发 / 完成）：
 * 当前正在查看该会话且空闲时回读消息，出现生成中消息则自动续传
 */
async function handleSessionActivity(sessionId: number) {
  if (currentSessionId.value !== sessionId || busy.value) return
  try {
    const res = await chatApi.listMsg(sessionId)
    // 回读期间已切换会话 / 进入发送：丢弃结果，避免串写
    if (currentSessionId.value !== sessionId || busy.value) return
    messages.value = res.data.map(toChatMessage)
    await followBottom()
    const pending = messages.value.find((m) => m.role === 'assistant' && m.status === 'running' && m.id != null)
    if (pending) void resumeGenerating(pending)
  } catch {
    // 回读失败：下一轮轮询检测到新活动时再重试
  }
}

/** 重新加载当前对话消息（终止后回显后端已落库的终止内容，避免占位一直显示"思考中"） */
async function reloadMessages() {
  const sessionId = currentSessionId.value
  if (!sessionId) return
  await loadMessages(sessionId)
  await followBottom()
}

/** 终止后延迟回读：取消生成由 worker 异步收尾，立即回读可能仍读到 running */
function reloadAfterStop(sessionId: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(async () => {
      if (currentSessionId.value === sessionId) {
        await reloadMessages()
      }
      resolve()
    }, 500)
  })
}

/**
 * 构建流式回调：发送与续传共用同一套「SSE 事件 → 步骤模型」写入逻辑
 */
function createStreamHandlers(message: ChatMessage, token: number): ChatStreamHandlers {
  return {
    onThinking: (chunk) => {
      applyThinking(message, chunk)
      if (activeToken === token) followBottom()
    },
    onContent: (chunk) => {
      appendContent(message, chunk)
      if (activeToken === token) followBottom()
    },
    onTool: (payload) => {
      applyTool(message, payload)
      if (activeToken === token) followBottom()
    },
    onRetry: (text) => {
      appendNotice(message, text, true)
      if (activeToken === token) followBottom()
    },
    onNotice: (text) => {
      appendNotice(message, text, false)
      if (activeToken === token) followBottom()
    },
    onSession: applySessionStatus,
    onStream: (streamId) => {
      message.id = streamId
    }
  }
}

/** 当前会话存在可续传的生成中消息时，恢复 SSE 续传（连接失败 / 未拿到流标识的兜底） */
function resumePending(sessionId: number): boolean {
  if (currentSessionId.value !== sessionId) return false
  const pending = messages.value.find((m) => m.role === 'assistant' && m.pending && m.id != null)
  if (!pending) return false
  void resumeGenerating(pending)
  return true
}

/**
 * 续传生成中的助手消息：从结果流起点重放全部增量，按原顺序重建执行过程
 */
async function resumeGenerating(msg: ChatMessage) {
  if (msg.id == null) return
  const sessionId = msg.sessionId
  // 占位消息未落库思考/正文，先清空步骤后按重放事件重建；最终状态统一以回读数据库为准
  resetLiveTurn(msg)
  msg.pending = true
  msg.processLoaded = true
  const token = ++activeToken
  if (sessionId != null) startReconcile(sessionId, token)
  try {
    const outcome = await resumeMessage(msg.id, createStreamHandlers(msg, token))
    if (activeToken !== token) return
    if (outcome === 'timeout') {
      // 未取得流标识等极端情况：以数据库为准回读，不终止后端生成
      if (sessionId != null) await reloadMessages()
      return
    }
    if (outcome === 'done' || outcome === 'error') {
      await reloadMessages()
    }
  } catch (e) {
    // 续传异常：保留已重放内容
  } finally {
    if (activeToken === token) await followBottom()
    // 仍有生成中消息（异常退出）时保留对账收敛，避免停在无流跟踪状态
    if (sessionId != null && activeToken === token
      && !messages.value.some((m) => m.role === 'assistant' && m.pending)) {
      stopReconcile(sessionId)
    }
    // 续传结束：若该会话存在排队消息，继续自动发送
    if (sessionId != null) void drainQueue(sessionId)
  }
}

// ---------------------- 对话标题修改 ----------------------

/** 重命名会话：弹框输入，校验长度并与 Desk 保持一致 */
function renameSession(session: Session) {
  modal
    .prompt(
      '',
      (value: string) => {
        const title = value.trim()
        if (!title) return t('business.chat.renameEmpty')
        if (title.length > 50) return t('business.chat.renameTooLong')
        return true
      },
      session.title || '',
      {
        title: t('business.chat.renameSession'),
        placeholder: t('business.chat.renamePlaceholder'),
        confirmButtonText: t('common.save')
      }
    )
    .then(({ value }) => {
      const title = value.trim()
      if (!title || title === session.title) return
      return chatApi.renameSession(session.id, title).then(() => {
        session.title = title
      })
    })
    .catch(() => {})
}

/** 删除对话 */
function deleteSession(session: Session) {
  modal
    .confirm(t('business.chat.deleteSessionConfirm', [session.title]))
    .then(async () => {
      await chatApi.deleteSession(session.id)
      clearQueue(session.id)
      if (currentSessionId.value === session.id) {
        currentSessionId.value = undefined
        messages.value = []
      }
      void loadSessionList()
    })
    .catch(() => {})
}

// ---------------------- 消息发送（SSE） ----------------------

/**
 * 驱动发送队列：当前会话空闲时逐条出队发送，轮次结束后继续下一条
 *   - 不在当前会话的队列保留，回到该会话空闲时再继续；
 *   - 发送失败时清空队列，避免自动续跑卡死。
 */
async function drainQueue(sessionId: number) {
  if (drainingSessions.has(sessionId)) return
  drainingSessions.add(sessionId)
  try {
    while (currentSessionId.value === sessionId && !busy.value) {
      const next = shiftQueuedMessage(sessionId)
      if (!next) break
      const ok = await dispatchRound(next.text, next.attachments)
      if (!ok) {
        clearQueue(sessionId)
        break
      }
    }
  } finally {
    drainingSessions.delete(sessionId)
  }
}

/**
 * 确保存在可写入的会话
 *   - 新建状态下首次发送才创建对话（左侧列表新增、右侧展示正文）；
 *   - 创建失败返回 null，并结束发送态。
 */
async function ensureSession(token: number): Promise<number | null> {
  if (currentSessionId.value) return currentSessionId.value
  try {
    const res = await chatApi.createSession(uuid.value, visitorId.value)
    const session = res.data
    // 新对话置顶（列表按 id 倒序）
    sessionList.value.unshift(session)
    // 等待创建期间已离开当前视图：会话已落库，但不再切换当前界面
    if (activeToken !== token) return null
    currentSessionId.value = session.id
    newChat.value = false
    syncUrlSessionId(session.id)
    return session.id
  } catch (e) {
    if (activeToken === token) modal.msgError(t('business.chat.sendFail'))
    return null
  }
}

/** 发送消息：空闲直接发送；生成中入队，当前轮结束后自动发送 */
async function handleSend() {
  const content = inputText.value.trim()
  const files = [...attachments.value]
  if (!content && files.length === 0) {
    modal.msgWarning(t('business.chat.questionRequired'))
    return
  }
  const sessionId = currentSessionId.value
  // 生成中：已有会话进入发送队列，不打断当前轮；建会话窗口内忽略重复提交
  if (busy.value) {
    if (!sessionId) return
    enqueueMessage(sessionId, content, files)
    inputText.value = ''
    clearAttachments()
    return
  }
  inputText.value = ''
  clearAttachments()
  await dispatchRound(content, files)
}

/** 发起一轮发送：建会话（如需）→ 乐观消息 → 流式接收 → 回读终态 */
async function dispatchRound(content: string, files: SessionAttachment[] = []): Promise<boolean> {
  if (busy.value) return false
  submitting.value = true
  const token = ++activeToken

  const sessionId = await ensureSession(token)
  if (sessionId == null || activeToken !== token) {
    if (activeToken === token) submitting.value = false
    return false
  }

  // 首条消息同步更新本地会话标题（与后端规则一致：仅按消息数量判断，后续消息不再修改）
  const currentSession = sessionList.value.find((item) => item.id === sessionId)
  const isFirstRound = messages.value.length === 0
  if (isFirstRound && currentSession) {
    const titleSource = content.trim() || files[0]?.name || ''
    if (titleSource) {
      currentSession.title = titleSource.length > 50 ? `${titleSource.slice(0, 47)}...` : titleSource
    }
  }

  // 本地追加用户消息与助手占位（running 即生成中，最终以回读数据库为准）
  const now = new Date().toISOString()
  const userMsg: ChatMessage = {
    sessionId,
    role: 'user',
    content,
    attachments: files,
    steps: [],
    status: 'completed',
    addTime: now
  }
  messages.value.push(userMsg)
  const assistantMsg: ChatMessage = {
    sessionId,
    parentMessageId: userMsg.id,
    role: 'assistant',
    content: '',
    steps: [],
    status: 'running',
    pending: true,
    processLoaded: true,
    processLoading: false,
    startedAt: Date.now(),
    addTime: now
  }
  messages.value.push(assistantMsg)
  /* 取回列表中的响应式代理：流式增量必须写入代理，直接改原始对象不会触发渲染 */
  const liveAssistantMsg = messages.value[messages.value.length - 1]
  if (currentSession) currentSession.status = 'running'
  submitting.value = false
  startReconcile(sessionId, token)
  await jumpToBottom()

  let ok = true
  /** 已重新挂载续传：由 resumeGenerating 接管对账与队列消费 */
  let resumed = false
  try {
    const outcome = await sendMessage(
      { uuid: uuid.value, visitorId: visitorId.value, sessionId, content, attachments: files },
      createStreamHandlers(liveAssistantMsg, token)
    )
    if (activeToken !== token) return ok
    if (outcome === 'timeout') {
      // 未取得流标识等极端情况：以数据库为准回读；仍有生成中消息则重新挂载续传
      await reloadMessages()
      resumed = resumePending(sessionId)
    } else if (outcome === 'done' || outcome === 'error') {
      // 终态以数据库为准（含完成/失败/截断状态与用量）
      await reloadMessages()
    }
    // 流结束后再次校准：Markdown 块（代码/表格等）渲染完成后高度变化
    await followBottom()
    requestAnimationFrame(() => followBottom())
  } catch (e) {
    ok = false
    if (activeToken === token) {
      try {
        await reloadMessages()
      } catch {
        // 离线等导致回读失败：保留本地消息，后续恢复后由对账收敛
      }
      resumed = resumePending(sessionId)
      if (!resumed) {
        modal.msgError(t('business.chat.sendFail'))
      } else {
        ok = true
      }
    }
  } finally {
    if (!resumed) {
      stopReconcile(sessionId)
      // 本轮结束：成功则继续消费队列，失败则清空，避免自动续跑
      if (ok) void drainQueue(sessionId)
      else clearQueue(sessionId)
    }
  }
  return ok
}

/**
 * 终止生成：先中断前端流（本地立即生效），再通知后端终止生成并清理工具调用进程
 * 后端终止失败时重试，仍失败则提示并重新拉取消息与后端状态收敛
 */
async function handleStop() {
  const sessionId = currentSessionId.value
  if (!generating.value || !sessionId) return
  // 终止即停止：清空该会话发送队列，不再自动续跑
  clearQueue(sessionId)
  stopReconcile(sessionId)
  // 先中断前端流（避免继续渲染、不再自动续传），后端终止为独立请求不影响此步
  stopMessage()
  activeToken++
  // 本地先标记中断态：避免等待回读期间短暂显示「已完成」
  const pendingMsg = [...messages.value].reverse().find((m) => m.role === 'assistant' && m.pending)
  if (pendingMsg) {
    pendingMsg.pending = false
    pendingMsg.status = 'aborted'
    pendingMsg.endedAt = Date.now()
  }
  const currentSession = sessionList.value.find((item) => item.id === sessionId)
  if (currentSession) currentSession.status = 'aborted'
  syncStatusRefresh()
  // 通知后端终止（失败重试），成功后再回读落库内容
  const stopped = await requestStop(sessionId)
  if (!stopped) {
    modal.msgError(t('business.chat.stopFail'))
  }
  // 稍候重新拉取消息：回显后端已落库的内容（aborted 中断），避免占位一直显示"思考中"
  void reloadAfterStop(sessionId)
}

/**
 * 请求后端终止会话（最多重试 3 次，退避 300/600ms），返回是否成功
 */
async function requestStop(sessionId: number): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await chatApi.stopStream(sessionId)
      return true
    } catch (e) {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
      }
    }
  }
  return false
}

// ---------------------- 访客信息 ----------------------

/** 访客下拉命令：查看访客信息 */
function handleVisitorCommand(command: string) {
  if (command === 'visitorInfo') {
    if (visitorId.value) visitorDialogVisible.value = true
  }
}

/** 打开帮助中心弹框 */
function openHelp() {
  closeMobilePanel()
  helpDialogVisible.value = true
}

// ---------------------- 会话消息 ----------------------

/** 消息发送时间：当天仅时分，跨天补充月日（无值返回空） */
function timeText(msg: ChatMessage) {
  return formatMessageTime(msg.addTime)
}

/** 复制消息正文 */
async function copyMessage(msg: ChatMessage) {
  if (!msg.content) return
  await copyText(msg.content)
  modal.msgSuccess(t('business.chat.copySuccess'))
}

/** 编辑用户消息：回填输入框并聚焦（发送后重新提问） */
function editMessage(msg: ChatMessage) {
  if (msg.role !== 'user' || busy.value) return
  inputText.value = msg.content
  nextTick(() => chatInputRef.value?.focus())
}

/** 删除消息：生成中禁止删除；用户提问由后端连带删除其后的助手回复 */
function removeMessage(msg: ChatMessage) {
  const sessionId = currentSessionId.value
  if (msg.id == null || !sessionId) return
  if (busy.value) {
    modal.msgWarning(t('business.chat.deleteMessageRunning'))
    return
  }
  modal
    .confirm(t('business.chat.deleteMessageConfirm'))
    .then(async () => {
      await chatApi.deleteMsg(sessionId, msg.id as number)
      await reloadMessages()
      modal.msgSuccess(t('common.deleteSuccess'))
    })
    .catch(() => {})
}

// ---------------------- 页面生命周期 ----------------------

/** 页面恢复可见 / 网络恢复 / bfcache 恢复：触发当前挂起流立即重连续传 */
function handleStreamReconnect() {
  if (!navigator.onLine) return
  reconnect()
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') handleStreamReconnect()
}

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('online', handleStreamReconnect)
  window.addEventListener('pageshow', handleStreamReconnect)
  void init()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('online', handleStreamReconnect)
  window.removeEventListener('pageshow', handleStreamReconnect)
  statusRefreshDisposed.value = true
  stopStatusRefresh()
  stopReconcile()
  stopMessage()
})
</script>

<style>
/* 公开页主题令牌：挂在 body 上，公开页及 teleport 到 body 的抽屉 / 弹层共用 */
body.public-chat-theme {
  --ac-bg: #ffffff;
  --ac-sidebar-bg: #f7f9fc;
  --ac-surface: #ffffff;
  --ac-border: #e5eaf0;
  --ac-border-soft: #eef3f8;
  --ac-text: #1c2430;
  --ac-text-regular: #475569;
  --ac-text-secondary: #64748b;
  --ac-text-muted: #a3b0c2;
  --ac-hover-bg: #f2f6fb;
  --ac-active-bg: #eaf2fc;
  --ac-user-bubble: #eef5ff;
  --ac-input-bg: #ffffff;
  --ac-input-border: #d9e2ec;
  --ac-shadow: 0 4px 20px rgba(16, 24, 40, 0.08);
  --ac-mask: rgba(0, 0, 0, 0.3);

  /* 公开页主色：参考百度品牌蓝 #4e6ef2 */
  --ac-primary: #4e6ef2;
  --ac-primary-hover: #3b5ce0;
  --ac-primary-soft: #f2f8ff;
  --ac-primary-solid: #4e6ef2;
  --ac-primary-solid-hover: #3b5ce0;
  --ac-primary-solid-active: #2f4fd1;
  --ac-on-primary: #ffffff;

  --ac-segmented-bg: #eef2f7;
  --ac-segmented-selected-bg: #ffffff;
  --ac-segmented-selected-color: #1c2430;
  --ac-segmented-color: #64748b;

  --el-color-primary: #4e6ef2;
  --el-color-primary-light-9: #eef2ff;
  --el-color-primary-light-8: #dbe3ff;
  --el-color-primary-light-7: #c8d3ff;
  --el-color-primary-light-5: #96a9fa;
  --el-color-primary-light-3: #7089f6;
  --el-color-primary-dark-2: #3b5ce0;
  --el-color-primary-dark-3: #2f4fd1;

  /* 会话区语义令牌：公开页自带深/浅取值，覆盖全局浅色常量 */
  --chat-text: #1f2328;
  --chat-text-secondary: #5c6672;
  --chat-text-tertiary: #7d8794;
  --chat-text-quaternary: #a8b0ba;
  --chat-border: #d3d9e0;
  --chat-border-strong: #a1aab4;
  --chat-panel-bg: #f0f3f6;
  --chat-code-bg: #f6f8fa;
  --chat-code-border: #d0d7de;
  --chat-code-inline-bg: rgba(31, 35, 40, 0.07);
  color-scheme: light;
}

body.public-chat-theme.public-chat-theme-dark {
  --ac-bg: #0f141a;
  --ac-sidebar-bg: #151b23;
  --ac-surface: #0f141a;
  --ac-border: #273240;
  --ac-border-soft: #1c2530;
  --ac-text: #e6edf5;
  --ac-text-regular: #becada;
  --ac-text-secondary: #94a3b8;
  --ac-text-muted: #6b7b8f;
  --ac-hover-bg: #1a222c;
  --ac-active-bg: rgba(255, 255, 255, 0.08);
  --ac-user-bubble: #172838;
  --ac-input-bg: #141b23;
  --ac-input-border: #2d3a4a;
  --ac-shadow: 0 4px 20px rgba(0, 0, 0, 0.45);
  --ac-mask: rgba(0, 0, 0, 0.6);

  --ac-primary: #8ea4ff;
  --ac-primary-hover: #a6b7ff;
  --ac-primary-soft: #172838;
  --ac-primary-solid: #4e6ef2;
  --ac-primary-solid-hover: #3b5ce0;
  --ac-primary-solid-active: #2f4fd1;
  --ac-on-primary: #ffffff;

  --ac-segmented-bg: #151c24;
  --ac-segmented-selected-bg: #25313f;
  --ac-segmented-selected-color: #e6edf5;
  --ac-segmented-color: #94a3b8;

  --el-color-primary: #8ea4ff;
  --el-color-primary-light-9: #1a2240;
  --el-color-primary-light-8: #1f2b52;
  --el-color-primary-light-7: #2a3a6b;
  --el-color-primary-light-5: #5f78d6;
  --el-color-primary-light-3: #7a92f0;
  --el-color-primary-dark-2: #a6b7ff;
  --el-color-primary-dark-3: #c0ccff;

  --chat-text: #e6edf3;
  --chat-text-secondary: #b3bcc8;
  --chat-text-tertiary: #8b949e;
  --chat-text-quaternary: #6b7280;
  --chat-border: #30363d;
  --chat-border-strong: #4b5563;
  --chat-panel-bg: #1b1f26;
  --chat-code-bg: #161b22;
  --chat-code-border: #30363d;
  --chat-code-inline-bg: rgba(240, 246, 252, 0.1);
  color-scheme: dark;
}

/* 实心主按钮统一使用实色底与对应前景色，保证对比度（暗色下为浅底深字） */
body.public-chat-theme .el-button--primary:not(.is-plain):not(.is-text):not(.is-link) {
  --el-button-text-color: var(--ac-on-primary);
  --el-button-hover-text-color: var(--ac-on-primary);
  --el-button-active-text-color: var(--ac-on-primary);
  --el-button-bg-color: var(--ac-primary-solid);
  --el-button-border-color: var(--ac-primary-solid);
  --el-button-hover-bg-color: var(--ac-primary-solid-hover);
  --el-button-hover-border-color: var(--ac-primary-solid-hover);
  --el-button-active-bg-color: var(--ac-primary-solid-active);
  --el-button-active-border-color: var(--ac-primary-solid-active);
}

/* 主色描边按钮 hover 填充时同样使用实色底，避免浅色主色配白字对比度不足 */
body.public-chat-theme .el-button--primary.is-plain:hover,
body.public-chat-theme .el-button--primary.is-plain:focus-visible {
  --el-button-hover-bg-color: var(--ac-primary-solid);
  --el-button-hover-border-color: var(--ac-primary-solid);
  --el-button-hover-text-color: var(--ac-on-primary);
}

body.public-chat-theme .el-button--primary.is-link:hover,
body.public-chat-theme .el-button--primary.is-text:hover {
  color: var(--ac-primary-hover);
}

/* 分页 / 单选按钮的选中实底同样使用实色主色 */
body.public-chat-theme .el-pager li.is-active,
body.public-chat-theme .el-pagination.is-background .el-pager li.is-active,
body.public-chat-theme .el-radio-button.is-active .el-radio-button__original-radio:not(:disabled) + .el-radio-button__inner {
  background-color: var(--ac-primary-solid);
  border-color: var(--ac-primary-solid);
  color: var(--ac-on-primary);
  box-shadow: -1px 0 0 0 var(--ac-primary-solid);
}
</style>

<style scoped>
.agent-chat-page {
  display: flex;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  width: 100%;
  color: var(--ac-text);
  background: var(--ac-bg);
}

.agent-chat-page.theme-dark {
  color-scheme: dark;
}

/* 右侧工作区：顶部栏 + 对话正文 / 工具面板 */
.chat-workspace {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.chat-workspace-body {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.chat-panel {
  /* 对话内容列宽：页面变宽时保持最大宽度，页面变窄时随容器收缩 */
  --chat-column-width: 860px;
  /* 底部浮动输入框预留高度：正文底部留白与回到底部按钮共用 */
  --chat-input-reserve: 180px;
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--ac-surface);
}

/* 会话附件选择：隐藏原生控件，由输入框回形针按钮触发 */
.file-input {
  display: none;
}

/* 对话正文容器：包裹滚动区与「回到底部」悬浮按钮 */
.chat-main {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.chat-body {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  /* 右侧为会话导航轨预留宽度，避免消息操作按钮被轨道悬停区覆盖 */
  padding: 24px 44px 24px 24px;
  background: var(--ac-surface);
}

/* 底部输入框为浮层时，预留其高度避免遮挡最后一条消息 */
.chat-body.has-floating-input {
  padding-bottom: var(--chat-input-reserve);
}

/* 底部输入区：作为「回到底部」按钮的定位容器，随输入框高度自适应 */
.chat-footer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9;
  pointer-events: none;
}

/* 回到底部按钮（内容列右侧悬浮，圆胶囊提升点击区域与观感；与输入框间隔 16px） */
.scroll-to-bottom {
  position: absolute;
  right: max(26px, calc((100% - var(--chat-column-width)) / 2 + 8px));
  bottom: calc(100% + 4px);
  z-index: 10;
  pointer-events: auto;
  width: 38px;
  height: 38px;
  border: 1px solid var(--el-border-color);
  border-radius: 50%;
  background: var(--ac-surface);
  color: var(--el-text-color-regular);
  font-size: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  transition: all 0.2s;
  animation: scroll-bottom-in 0.25s ease;

  &:hover {
    color: var(--el-color-primary);
    border-color: var(--el-color-primary);
    box-shadow: 0 4px 14px color-mix(in srgb, var(--ac-primary) 30%, transparent);
    transform: translateY(-2px);
  }

  &:active {
    transform: translateY(0);
  }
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

/* 新建对话：中央区域展示输入框（整体居中，向上微调） */
.chat-new {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.chat-new-inner {
  width: 100%;
  max-width: var(--chat-column-width);
  /* 向上挪动：居中基础上通过下边距上移 */
  margin-bottom: 20vh;
}

/* 新建对话：Agent 名称（大） + 介绍（中） */
.chat-new-title {
  text-align: center;
  font-size: 26px;
  font-weight: 600;
  color: var(--ac-text);
  margin-bottom: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-new-sub {
  text-align: center;
  font-size: 17px;
  color: var(--ac-text-secondary);
  margin-bottom: 24px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* --- 移动端自适应：会话面板浮层 + 遮罩，跨断点自动收展 --- */
@media (max-width: 992px) {
  .agent-chat-page {
    position: relative;
    /* 禁止双击 / 双指缩放与点击高亮，仅保留单指滚动；旧版 iOS 由脚本手势兜底 */
    touch-action: pan-x pan-y;
    overscroll-behavior: none;
    -webkit-tap-highlight-color: transparent;
    -webkit-touch-callout: none;
  }

  /* 遮罩：面板展开时覆盖正文，点击关闭 */
  .session-mask {
    position: absolute;
    inset: 0;
    z-index: 19;
    background: var(--ac-mask);
  }

  .chat-body {
    overscroll-behavior: contain;
    padding: 16px calc(12px + env(safe-area-inset-right, 0px)) 16px calc(12px + env(safe-area-inset-left, 0px));
  }

  .chat-panel {
    --chat-input-reserve: 150px;
  }

  /* 移动端输入区顶部留白为 8px，按钮补 8px 保持与输入框间隔 16px */
  .scroll-to-bottom {
    bottom: calc(100% + 8px);
  }

  .chat-new-title {
    font-size: 22px;
  }

  .chat-new-sub {
    font-size: 15px;
  }
}

/* 窄屏：工作栏展开时正文区全屏展示，隐藏会话列表与对话正文 / 输入框 */
@media (max-width: 992px) {
  .agent-chat-page.tool-open {
    .session-panel,
    .chat-panel {
      display: none;
    }
  }
}
</style>
