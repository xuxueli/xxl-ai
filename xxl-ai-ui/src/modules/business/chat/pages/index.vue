<!--
  AgentChat（Agent 公开对话页）
  免登录访问：左侧维护多个对话，右侧对话正文（SSE 流式）
-->
<template>
  <div class="agent-chat-page" :class="{ 'theme-dark': chatThemeDark, 'tool-open': toolPanelVisible }">
    <!-- 移动端遮罩：会话面板以覆盖抽屉展开时显示，点击关闭（工作栏展开时侧栏改为占位或互斥，无需遮罩） -->
    <div v-if="isMobile && !collapsed && !toolPanelVisible" class="session-mask" @click="closeMobilePanel" />
    <!-- 左侧：会话列表（100% 高度） -->
    <aside class="session-panel" :class="{ collapsed }">
      <div class="session-header">
        <div class="agent-title" @click="handleRefresh" :title="t('business.chat.refresh')">
          <img v-if="logo" :src="logo" class="agent-logo" alt="logo" />
          <span class="agent-name">{{ agent?.name || 'Agent' }}</span>
        </div>
        <div class="session-actions">
          <el-button class="new-chat-btn" type="primary" plain round icon="Plus" @click="handleNewChat">
            {{ t('business.chat.newChat') }}
          </el-button>
        </div>
      </div>
      <div class="session-list" v-loading="sessionLoading">
        <div
          v-for="session in sessionList"
          :key="session.id"
          class="session-item"
          :class="{ active: session.id === currentSessionId }"
          @click="selectSession(session.id)"
        >
          <template v-if="editingSessionId === session.id">
            <el-input
              v-model="editingTitle"
              class="session-title-input"
              size="small"
              maxlength="50"
              @click.stop
              @keyup.enter="saveSessionTitle(session)"
              @keyup.esc="cancelSessionTitle"
              @blur="saveSessionTitle(session)"
            />
          </template>
          <template v-else>
            <span class="session-title" :title="session.title">{{ session.title }}</span>
            <el-icon class="session-edit" @click.stop="startEditSessionTitle(session)"><EditPen /></el-icon>
          </template>
          <el-icon class="session-del" @click.stop="deleteSession(session)"><Delete /></el-icon>
          <span v-if="isSessionRunning(session)" class="session-running" :title="t('business.chat.sessionRunning')"></span>
        </div>
        <el-empty v-if="!sessionLoading && sessionList.length === 0" :description="t('business.chat.noSession')" :image-size="60" />
      </div>
      <!-- 底部：访客信息 + 主题切换 + 全屏切换 -->
      <div class="session-footer">
        <el-dropdown trigger="click" @command="handleVisitorCommand">
          <span class="visitor-trigger" :title="visitorId">
            <el-icon class="visitor-icon"><User /></el-icon>
            <span class="visitor-label">{{ t('business.chat.visitor') }}</span>
            <el-icon class="visitor-arrow"><ArrowDown /></el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item :command="'visitorInfo'" :disabled="!visitorId">
                {{ t('business.chat.visitorInfo') }}
              </el-dropdown-item>
              <el-dropdown-item :command="'about'">
                {{ t('business.chat.about') }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <div class="session-footer-actions">
          <!-- 主题切换：公开页独立，不受管理端影响 -->
          <SvgIcon
            class="footer-theme"
            :icon-class="chatThemeDark ? 'sunny' : 'moon'"
            :title="t('business.chat.themeToggle')"
            @click="toggleChatTheme"
          />
          <SvgIcon
            class="footer-fullscreen"
            :icon-class="isFullscreen ? 'exit-fullscreen' : 'fullscreen'"
            :title="isFullscreen ? t('business.chat.exitFullscreen') : t('business.chat.fullscreen')"
            @click="toggleFullscreen"
          />
        </div>
      </div>
    </aside>

    <!-- 右侧：顶部栏 + 对话正文 / 工具面板 -->
    <div class="chat-workspace">
      <!-- 顶部栏：横跨对话区与工具面板 -->
      <div class="chat-header">
        <el-icon
          class="panel-toggle"
          :title="collapsed ? t('business.chat.expandMenu') : t('business.chat.collapseMenu')"
          @click="togglePanel"
        >
          <Expand v-if="collapsed" />
          <Fold v-else />
        </el-icon>
        <span class="chat-intro">{{ agent?.intro || '' }}</span>
        <button
          class="tool-toggle"
          :class="{ active: toolPanelVisible }"
          :title="t('business.chat.toolPanel.title')"
          @click="toggleToolPanel"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <rect x="2.5" y="3.5" width="15" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M7 7.2 9.6 10 7 12.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M12.8 4.2v11.6" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
      </div>

      <div class="chat-workspace-body">
        <main class="chat-panel">
          <div class="chat-main">
        <div class="chat-body" :class="{ 'has-floating-input': !!currentSessionId }" ref="chatBodyRef" @scroll="handleScroll">
          <template v-if="currentSessionId">
            <div v-for="(msg, index) in messages" :key="index" class="msg-row" :class="msg.role" :data-message-id="msg.id">
              <div class="msg-body">
                <div class="msg-bubble">
                  <!-- 助手消息：执行过程时间线（思考/工具/正文 + 轮次状态） -->
                  <MessageTimeline
                    v-if="msg.role === 'assistant'"
                    :message="msg"
                    :file-link-base="fileLinkBase"
                    :load-events="loadMessageEvents"
                  />
                  <!-- 访客输入：文本 + 附件卡片 -->
                  <div v-else class="user-message">
                    <span v-if="msg.content" class="user-text">{{ msg.content }}</span>
                    <div v-if="msg.attachments?.length" class="message-files">
                      <ChatFileCard
                        v-for="file in msg.attachments"
                        :key="file.path"
                        :file="file"
                        :download-url="fileDownloadUrl(file)"
                      />
                    </div>
                  </div>
                </div>
                <!-- 底部操作：发送时间 + 复制 / 删除 /（用户消息）编辑 -->
                <div v-if="!msg.pending" class="message-actions">
                  <span class="message-time">{{ timeText(msg) }}</span>
                  <el-tooltip :content="t('common.copy')" placement="bottom">
                    <el-icon class="action" @click="copyMessage(msg)"><CopyDocument /></el-icon>
                  </el-tooltip>
                  <el-tooltip :content="t('common.delete')" placement="bottom">
                    <el-icon class="action" @click="removeMessage(msg)"><Delete /></el-icon>
                  </el-tooltip>
                  <el-tooltip v-if="msg.role === 'user'" :content="t('business.chat.editAndRetry')" placement="bottom">
                    <el-icon class="action" @click="editMessage(msg)"><EditPen /></el-icon>
                  </el-tooltip>
                </div>
              </div>
            </div>
          </template>
          <!-- 新建对话：中间区域展示输入框，输入+发送后才生成对话 -->
          <div v-else-if="newChat" class="chat-new">
            <div class="chat-new-inner">
              <div class="chat-new-title">{{ agent?.name || 'Agent' }}</div>
              <div v-if="agent?.intro" class="chat-new-sub">{{ agent.intro }}</div>
              <div class="chat-input-inner">
                <div v-if="attachments.length" class="composer-files">
                  <ChatFileCard
                    v-for="file in attachments"
                    :key="file.path"
                    :file="file"
                    removable
                    :download-url="fileDownloadUrl(file)"
                    @remove="removeAttachment(file)"
                  />
                </div>
                <el-input
                  ref="newChatInputRef"
                  v-model="inputText"
                  type="textarea"
                  :autosize="{ minRows: 2, maxRows: 5 }"
                  resize="none"
                  :placeholder="t('business.chat.inputPlaceholder')"
                  @keydown.enter.exact.prevent="handleSend"
                />
                <div class="input-footer">
                  <span class="input-tip">{{ t('business.chat.enterTip') }}</span>
                  <el-button text circle :loading="uploading" :title="t('business.chat.uploadFile')" @click="triggerFileUpload">
                    <el-icon><Paperclip /></el-icon>
                  </el-button>
                  <el-button
                    circle
                    type="primary"
                    :disabled="busy || uploading || (!inputText.trim() && attachments.length === 0)"
                    :title="t('business.chat.send')"
                    @click="handleSend"
                  >
                    <el-icon><Promotion /></el-icon>
                  </el-button>
                </div>
              </div>
            </div>
          </div>
          <el-empty v-else :description="t('business.chat.selectSession')" :image-size="80" />
        </div>
        <!-- 轮次导航轨：悬停预览、点击 / 拖动按轮次跳转 -->
        <ConversationRail v-if="currentSessionId" :messages="messages" :scroll-el="chatBodyRef" :format-time="timeText" />
        <!-- 回到底部按钮：用户上翻阅读时显示，点击平滑吸底并恢复自动跟随 -->
        <button
          v-if="currentSessionId && !nearBottom"
          class="scroll-to-bottom"
          :title="t('business.chat.scrollToBottom')"
          @click="goBottom"
        >
          <el-icon><ArrowDown /></el-icon>
        </button>
      </div>
      <div class="chat-input" v-if="currentSessionId">
        <div class="chat-input-inner">
          <!-- 发送队列：生成中提交的内容排队，当前轮结束后自动发送 -->
          <div v-if="currentQueue.length" class="chat-queue">
            <div class="chat-queue-header">{{ t('business.chat.queueTitle') }} · {{ currentQueue.length }}</div>
            <div v-for="(item, index) in currentQueue" :key="item.id" class="chat-queue-item">
              <span class="chat-queue-index">{{ index + 1 }}</span>
              <span class="chat-queue-text" :title="queueLabel(item)">{{ queueLabel(item) }}</span>
              <button type="button" class="chat-queue-remove" :title="t('business.chat.queueRemove')" @click="removeQueuedMessage(item.id)">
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
              :download-url="fileDownloadUrl(file)"
              @remove="removeAttachment(file)"
            />
          </div>
          <el-input
            ref="chatInputRef"
            v-model="inputText"
            type="textarea"
            :autosize="{ minRows: 1, maxRows: 5 }"
            resize="none"
            :placeholder="generating ? t('business.chat.queuePlaceholder') : t('business.chat.inputPlaceholder')"
            @keydown.enter.exact.prevent="handleSend"
          />
          <div class="input-footer">
            <span class="input-tip">{{ t('business.chat.enterTip') }}</span>
            <el-button text circle :loading="uploading" :title="t('business.chat.uploadFile')" @click="triggerFileUpload">
              <el-icon><Paperclip /></el-icon>
            </el-button>
            <el-button v-if="generating" circle type="danger" :title="t('business.chat.stop')" @click="handleStop">
              <el-icon><VideoPause /></el-icon>
            </el-button>
            <el-button
              v-else
              circle
              type="primary"
              :disabled="(!inputText.trim() && attachments.length === 0) || submitting || uploading"
              :title="t('business.chat.send')"
              @click="handleSend"
            >
              <el-icon><Promotion /></el-icon>
            </el-button>
          </div>
          </div>
        </div>
        </main>

        <!-- 工具面板：文件 / 会话观测 -->
        <ChatToolPanel
          v-if="toolPanelVisible"
          :uuid="uuid"
          :visitor-id="visitorId"
          :session-id="currentSessionId"
          :refresh-token="fileRefreshToken"
        />
      </div>
    </div>

    <!-- 访客信息弹框：展示当前访客标识 -->
    <el-dialog v-model="visitorDialogVisible" :title="t('business.chat.visitorInfo')" width="min(520px, 92vw)" append-to-body>
      <el-descriptions :column="1" border>
        <el-descriptions-item :label="t('business.chat.visitorId')">
          <span class="visitor-id">{{ visitorId }}</span>
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button icon="CopyDocument" @click="copyVisitorId">{{ t('common.copy') }}</el-button>
        <el-button type="primary" @click="visitorDialogVisible = false">{{ t('modal.confirmButton') }}</el-button>
      </template>
    </el-dialog>

    <!-- 关于弹框：平台介绍（与管理端帮助中心一致） -->
    <el-dialog v-model="aboutDialogVisible" :title="t('business.chat.about')" width="min(720px, 92vw)" append-to-body>
      <div class="about-card">
        <h2>{{ brandName }}｜{{ t('app.title') }}</h2>
        <p>{{ t('help.intro') }}</p>
        <div class="about-actions">
          <el-button plain icon="Cloudy" @click="openExternal(GITHUB_URL)">{{ t('help.github') }}</el-button>
          <el-button plain icon="HomeFilled" @click="openExternal(DOCS_URL)">{{ t('help.docs') }}</el-button>
        </div>
        <el-divider />
        <p class="about-footer">Powered by <b>{{ brandName }}</b> v{{ version }}</p>
      </div>
    </el-dialog>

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
import defaultSettings from '@/default-settings'
import logo from '@/assets/images/logo.png'
import { useRoute, useRouter } from 'vue-router'
import { chatApi } from '../api'
import { useChatStream } from '../composables/useChatStream'
import { useChatTheme } from '../composables/useChatTheme'
import { useChatAttachments } from '../composables/useChatAttachments'
import { useChatDraft } from '../composables/useChatDraft'
import { useMessageQueue } from '../composables/useMessageQueue'
import { useSessionTitle } from '../composables/useSessionTitle'
import { useSessionReconcile } from '../composables/useSessionReconcile'
import { useSessionStatusRefresh } from '../composables/useSessionStatusRefresh'
import { UPLOAD_ACCEPT } from '@/utils/fileTypes'
import MessageTimeline from '../components/MessageTimeline.vue'
import ConversationRail from '../components/ConversationRail.vue'
import ChatFileCard from '../components/ChatFileCard.vue'
import ChatToolPanel from '../components/toolPanel/ChatToolPanel.vue'
import type { AgentChatInfo, ChatMessage } from '../types'
import type { Session, SessionAttachment, SessionMessage } from '@/modules/business/session/types'
import { appendContent, appendNotice, applyThinking, applyTool, buildMessageSteps, resetLiveTurn } from '../utils/turnSteps'
import { parseTimeValue } from '../utils/time'
import type { ChatStreamHandlers } from '../composables/useChatStream'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'
import { SvgIcon } from '@/components'
import { useFullscreen } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const { sendMessage, resumeMessage, stopMessage } = useChatStream()

/** 公开页主题：与管理端隔离，页面内可切换深浅色 */
const { dark: chatThemeDark, toggleMode: toggleChatTheme } = useChatTheme()

const route = useRoute()
const router = useRouter()

/** 浏览器全屏状态与切换（vueuse） */
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()

const uuid = ref<string>(String(route.params.uuid || ''))
const visitorId = ref<string>('')
const visitorDialogVisible = ref(false)
const aboutDialogVisible = ref(false)
/** 平台外链（与管理端帮助中心一致） */
const GITHUB_URL = 'https://github.com/xuxueli/xxl-ai'
const DOCS_URL = 'https://www.xuxueli.com/xxl-ai/'
const { brandName, version } = defaultSettings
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
/** 右侧工具面板 */
const toolPanelVisible = ref(false)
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

/** 后台会话状态刷新：未被前台流跟踪的运行中会话定时回读状态点 */
const { statusRefreshDisposed, isSessionRunning, applySessionStatus, syncStatusRefresh, stopStatusRefresh } = useSessionStatusRefresh({
  sessionList,
  isReconciling: (sessionId) => reconcileTimers.has(sessionId),
  // 无访客标识时不回读，返回 null 跳过合并
  fetchSessions: async () => (visitorId.value ? (await chatApi.listSession(uuid.value, visitorId.value)).data : null)
})

/** 是否贴近对话底部（控制「回到底部」按钮显隐与流式自动跟随） */
const nearBottom = ref(true)
/** 会话滚动位置：会话 id → scrollTop（切换会话后恢复阅读位置） */
const scrollCache = new Map<number, number>()
/** 发送队列：按会话维护待发送消息（纯状态操作，发送编排留在页面） */
const { currentQueue, drainingSessions, enqueueMessage, queueLabel, shiftQueuedMessage, removeQueuedMessage, clearQueue } =
  useMessageQueue(currentSessionId)
/** 新建对话状态：未建会话，中间区域展示输入框 */
const newChat = ref(false)
const newChatInputRef = ref<any>()
/** 底部输入框（编辑用户消息时回填并聚焦） */
const chatInputRef = ref<any>()
/** 移动端断点（与管理端布局一致） */
const mobileMedia = window.matchMedia('(max-width: 992px)')
/** 窄屏手机断点：低于 600px 时菜单栏与工作栏互斥，平板（600~992px）改为并排占位 */
const narrowMedia = window.matchMedia('(max-width: 599px)')
/** 是否移动端：用于遮罩与面板关闭交互 */
const isMobile = ref(mobileMedia.matches)
/** 是否窄屏手机：用于菜单栏与工作栏互斥联动 */
const isNarrow = ref(narrowMedia.matches)
/** 左侧会话面板折叠状态（移动端初始折叠） */
const collapsed = ref(isMobile.value)
/** 窄屏互斥期间工作栏被临时收起：侧栏关闭后自动恢复 */
let restoreToolPanelOnClose = false
/** 对话标题编辑：编辑态与保存 */
const { editingSessionId, editingTitle, startEditSessionTitle, saveSessionTitle, cancelSessionTitle } = useSessionTitle()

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

/** 新建对话：不立即建会话，进入新建状态并聚焦输入框，输入+发送后才生成对话 */
function handleNewChat() {
  closeMobilePanel()
  // 已在新建对话状态：提示并聚焦，不重复进入
  if (newChat.value && !currentSessionId.value) {
    modal.msgWarning(t('business.chat.newChatAlready'))
    newChatInputRef.value?.focus()
    return
  }
  // 离开当前会话：断开前台流（后端继续生成，返回时续传）
  detachStream()
  saveScrollPosition()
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

/** 展开左侧对话面板：窄屏下与工作栏互斥，先收起工作栏并记录待恢复 */
function openSidebar() {
  if (isNarrow.value && toolPanelVisible.value) {
    toolPanelVisible.value = false
    restoreToolPanelOnClose = true
  }
  collapsed.value = false
}

/** 收起左侧对话面板：窄屏互斥期间若工作栏被临时收起，关闭侧栏后自动恢复 */
function collapseSidebar() {
  collapsed.value = true
  if (isNarrow.value && restoreToolPanelOnClose) {
    restoreToolPanelOnClose = false
    toolPanelVisible.value = true
  }
}

/** 折叠/展开左侧对话面板 */
function togglePanel() {
  if (collapsed.value) {
    openSidebar()
  } else {
    collapseSidebar()
  }
}

/** 移动端关闭会话面板：遮罩点击 / 选中会话后调用 */
function closeMobilePanel() {
  if (isMobile.value) collapseSidebar()
}

/** 展开工具面板：窄屏下与菜单栏互斥，直接收起侧栏且不触发工作栏恢复 */
function openToolPanel() {
  if (isNarrow.value && !collapsed.value) {
    restoreToolPanelOnClose = false
    collapsed.value = true
  }
  toolPanelVisible.value = true
}

/** 切换右侧工具面板 */
function toggleToolPanel() {
  if (toolPanelVisible.value) {
    toolPanelVisible.value = false
    return
  }
  openToolPanel()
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

/** 选中对话：加载消息 */
async function selectSession(sessionId: number) {
  // 移动端选中会话后收起面板，露出正文
  closeMobilePanel()
  // 点击当前对话：无需重复加载/续传
  if (sessionId === currentSessionId.value) return
  // 切换会话：断开上一个会话的前台流（后端继续生成，返回时续传）
  detachStream()
  saveScrollPosition()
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
    onTool: (payload) => applyTool(message, payload),
    onRetry: (text) => appendNotice(message, text, true),
    onNotice: (text) => appendNotice(message, text, false),
    onSession: applySessionStatus,
    onStream: (streamId) => {
      message.id = streamId
    }
  }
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
    if (sessionId != null) stopReconcile(sessionId)
    // 续传结束：若该会话存在排队消息，继续自动发送
    if (sessionId != null) void drainQueue(sessionId)
  }
}

// ---------------------- 对话标题修改 ----------------------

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
  const currentSession = sessionList.value.find((item) => item.id === sessionId)
  if (currentSession) currentSession.status = 'running'
  submitting.value = false
  startReconcile(sessionId, token)
  await jumpToBottom()

  let ok = true
  try {
    const outcome = await sendMessage(
      { uuid: uuid.value, visitorId: visitorId.value, sessionId, content, attachments: files },
      createStreamHandlers(liveAssistantMsg, token)
    )
    if (activeToken !== token) return ok
    if (outcome === 'timeout') {
      // 未取得流标识等极端情况：以数据库为准回读，不终止后端生成
      await reloadMessages()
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
      modal.msgError(t('business.chat.sendFail'))
      await reloadMessages()
    }
  } finally {
    stopReconcile(sessionId)
    // 首条消息后后端自动生成了对话标题（首次提问内容，超50字截断补"..."），本地同步刷新左侧标题
    const session = sessionList.value.find((c) => c.id === sessionId)
    if (session) {
      const title = content.trim() || files[0]?.name || ''
      if (title) {
        session.title = title.length > 50 ? title.slice(0, 47) + '...' : title
      }
    }
    // 本轮结束：成功则继续消费队列，失败则清空，避免自动续跑
    if (ok) void drainQueue(sessionId)
    else clearQueue(sessionId)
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

/** 访客下拉命令：查看访客信息 / 关于平台 */
function handleVisitorCommand(command: string) {
  if (command === 'visitorInfo') {
    if (!visitorId.value) return
    visitorDialogVisible.value = true
  } else if (command === 'about') {
    aboutDialogVisible.value = true
  }
}

/** 复制访客标识 */
async function copyVisitorId() {
  if (!visitorId.value) return
  await copyText(visitorId.value)
  modal.msgSuccess(t('business.chat.copySuccess'))
}

/** 打开外部链接 */
function openExternal(url: string) {
  window.open(url, '_blank')
}

// ---------------------- 会话消息 ----------------------

/** 消息发送时间：当天仅时分，跨天补充月日（无值返回空） */
function timeText(msg: ChatMessage) {
  const timestamp = parseTimeValue(msg.addTime)
  if (timestamp === undefined) return ''
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  const hourMinute = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const now = new Date()
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  return sameDay ? hourMinute : `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hourMinute}`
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

// ---------------------- 滚动 ----------------------

/** 记录当前会话滚动位置（切换 / 离开会话前调用） */
function saveScrollPosition() {
  const el = chatBodyRef.value
  const sessionId = currentSessionId.value
  if (!el || !sessionId) return
  scrollCache.set(sessionId, el.scrollTop)
}

/** 恢复指定会话滚动位置：无历史记录时定位到底部 */
async function restoreScrollPosition(sessionId: number) {
  await nextTick()
  const el = chatBodyRef.value
  if (!el) return
  const top = scrollCache.get(sessionId)
  if (top === undefined) {
    nearBottom.value = true
    el.scrollTop = el.scrollHeight
    return
  }
  el.scrollTop = Math.min(top, el.scrollHeight)
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

/**
 * 对话区域滚动：计算是否贴近底部
 *   - 非底部（用户上翻阅读中）时显示「回到底部」按钮，流式期间不再强制吸底；
 *   - 贴近底部时保持自动跟随最新内容。
 */
function handleScroll() {
  const el = chatBodyRef.value
  if (!el) return
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight
  nearBottom.value = distance < 80
}

/** 回到对话底部（用户点击「回到底部」按钮，平滑滚动并恢复自动跟随） */
function goBottom() {
  const el = chatBodyRef.value
  if (!el) return
  nearBottom.value = true
  smoothScrollBottom(el)
}

/**
 * 自动跟随底部：仅当用户停留在底部附近时瞬时吸底
 *   - 流式输出逐 chunk 保持贴底，不打断用户上翻阅读。
 */
async function followBottom() {
  if (!nearBottom.value) return
  await jumpToBottom()
}

/**
 * 立即定位到底部（进入/切换会话、发送消息、刷新恢复）
 *   - 不依赖 nearBottom：这些场景应强制贴底。
 */
async function jumpToBottom() {
  nearBottom.value = true
  await nextTick()
  const el = chatBodyRef.value
  if (el) el.scrollTop = el.scrollHeight
}

/**
 * 资源加载完成后校准吸底
 *   - 刷新进入会话时，Markdown 图片 / 字体等异步加载会撑高正文，首次渲染的滚动高度不完整；
 *   - 仅在用户仍停留在底部附近时校准，避免打断上翻阅读。
 */
function pinBottomAfterAssets() {
  const body = chatBodyRef.value
  if (!body) return
  const pin = () => {
    if (nearBottom.value) void jumpToBottom()
  }
  // 再等一帧，确保首屏布局稳定
  requestAnimationFrame(pin)
  body.querySelectorAll('img').forEach((img) => {
    if (!img.complete) img.addEventListener('load', pin, { once: true })
  })
  if (document.readyState !== 'complete') {
    window.addEventListener('load', pin, { once: true })
  }
}

/**
 * 自定义快速平滑滚动到底部（约 260ms）
 *   - 浏览器默认 smooth 在长距离下偏慢，改用 requestAnimationFrame 控制时长与缓动，快而顺滑；
 *   - easeOutCubic 缓动：先快后慢，观感接近主流聊天工具。
 */
function smoothScrollBottom(el: HTMLElement) {
  const targetTop = el.scrollHeight
  const startTop = el.scrollTop
  const distance = targetTop - startTop
  if (distance <= 0) return
  const duration = 260
  const startTime = performance.now()
  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
  function tick(now: number) {
    const progress = Math.min((now - startTime) / duration, 1)
    el.scrollTop = startTop + distance * easeOutCubic(progress)
    if (progress < 1) {
      requestAnimationFrame(tick)
    }
  }
  requestAnimationFrame(tick)
}

// ---------------------- 移动端触摸手势防护 ----------------------

/** 最近一次触摸结束时间：用于双击放大兜底判定 */
let lastTouchEndTime = 0

/** iOS 手势事件阻止默认行为：禁用双指缩放（旧版 Safari 不识别 touch-action） */
function preventTouchGesture(event: Event) {
  event.preventDefault()
}

/** 双击放大兜底：非可编辑目标 300ms 内连续触摸结束则阻止默认行为（兼容 iOS 13.4 以下） */
function preventDoubleTapZoom(event: TouchEvent) {
  const now = Date.now()
  const target = event.target
  const editable = target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')
  if (!editable && now - lastTouchEndTime <= 300) {
    event.preventDefault()
  }
  lastTouchEndTime = now
}

// ---------------------- 页面初始化 ----------------------

/** 视口跨移动端断点：进入移动端折叠左侧会话并收起右侧工具面板，回到 PC 端展开左侧会话 */
function handleViewportChange(event: MediaQueryListEvent) {
  isMobile.value = event.matches
  // 移动端默认折叠两侧面板：左侧会话滑出、右侧工具面板关闭，避免遮挡正文
  collapsed.value = event.matches
  restoreToolPanelOnClose = false
  if (event.matches) toolPanelVisible.value = false
}

/** 视口跨窄屏断点：从平板缩到手机宽度且两栏同时打开时，收起侧栏只保留工作栏 */
function handleNarrowChange(event: MediaQueryListEvent) {
  isNarrow.value = event.matches
  if (!event.matches) {
    restoreToolPanelOnClose = false
  } else if (toolPanelVisible.value && !collapsed.value) {
    collapsed.value = true
  }
}

onMounted(() => {
  mobileMedia.addEventListener('change', handleViewportChange)
  narrowMedia.addEventListener('change', handleNarrowChange)
  // gesture 事件仅 iOS Safari 触发，touchend 仅触屏触发，桌面端不受影响
  document.addEventListener('gesturestart', preventTouchGesture, { passive: false })
  document.addEventListener('gesturechange', preventTouchGesture, { passive: false })
  document.addEventListener('touchend', preventDoubleTapZoom, { passive: false })
  init()
})

onBeforeUnmount(() => {
  mobileMedia.removeEventListener('change', handleViewportChange)
  narrowMedia.removeEventListener('change', handleNarrowChange)
  document.removeEventListener('gesturestart', preventTouchGesture)
  document.removeEventListener('gesturechange', preventTouchGesture)
  document.removeEventListener('touchend', preventDoubleTapZoom)
  statusRefreshDisposed.value = true
  stopStatusRefresh()
  stopReconcile()
  stopMessage()
})
</script>

<style scoped>
.agent-chat-page {
  /* 公开页主题令牌：与管理端隔离，由 useChatTheme 切换 .theme-dark */
  --ac-bg: #f5f6fa;
  --ac-surface: #fff;
  --ac-border: #e4e7ed;
  --ac-border-soft: #f0f0f0;
  --ac-text: #303133;
  --ac-text-regular: #606266;
  --ac-text-secondary: #909399;
  --ac-text-muted: #a8abb2;
  --ac-hover-bg: #f5f7fa;
  --ac-active-bg: var(--el-color-primary-light-9);
  --ac-user-bubble: #e8f0fe;
  --ac-input-bg: #f7f8fa;
  --ac-input-border: #dcdfe6;
  --ac-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  --ac-mask: rgba(0, 0, 0, 0.3);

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

  display: flex;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  width: 100%;
  color: var(--ac-text);
  color-scheme: light;
  background: var(--ac-bg);
}

.agent-chat-page.theme-dark {
  --ac-bg: #0f1115;
  --ac-surface: #171a21;
  --ac-border: #2a2f38;
  --ac-border-soft: #232830;
  --ac-text: #e5e7eb;
  --ac-text-regular: #c0c4cc;
  --ac-text-secondary: #8b929c;
  --ac-text-muted: #6b7280;
  --ac-hover-bg: #22262e;
  --ac-active-bg: #232830;
  --ac-user-bubble: #1e3a5f;
  --ac-input-bg: #1b1f26;
  --ac-input-border: #333a45;
  --ac-shadow: 0 4px 20px rgba(0, 0, 0, 0.45);
  --ac-mask: rgba(0, 0, 0, 0.6);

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

.session-panel {
  width: 220px;
  flex-shrink: 0;
  height: 100%;
  background: var(--ac-surface);
  border-right: 1px solid var(--ac-border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition:
    width 0.25s ease,
    border-right-color 0.25s ease;

  /* 折叠：面板收窄至 0，内容随之隐藏 */
  &.collapsed {
    width: 0;
    border-right-color: transparent;
  }
}

.session-header {
  padding: 14px 16px;
  border-bottom: 1px solid var(--ac-border-soft);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.agent-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}

.agent-logo {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  flex-shrink: 0;
}

.agent-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 新建对话：按钮形式，水平居中于左侧面板 */
.session-actions {
  display: flex;
  justify-content: center;
}

.session-actions .new-chat-btn {
  width: 100%;
  font-weight: 500;
  /* 淡色主题：常态/悬浮/按下均取浅色调，观感柔和；不描边 */
  --el-button-bg-color: var(--el-color-primary-light-9);
  --el-button-border-color: transparent;
  --el-button-text-color: var(--el-color-primary-light-3);
  --el-button-hover-bg-color: var(--el-color-primary-light-8);
  --el-button-hover-border-color: transparent;
  --el-button-hover-text-color: var(--el-color-primary-light-3);
  --el-button-active-bg-color: var(--el-color-primary-light-8);
  --el-button-active-border-color: transparent;
  --el-button-active-text-color: var(--el-color-primary-light-3);
}

/* 深色：改为实底主色按钮 + 白字，避免浅色调在深色底上发灰 */
.agent-chat-page.theme-dark .session-actions .new-chat-btn {
  --el-button-bg-color: var(--el-color-primary);
  --el-button-border-color: var(--el-color-primary);
  --el-button-text-color: #fff;
  --el-button-hover-bg-color: var(--el-color-primary-dark-2);
  --el-button-hover-border-color: var(--el-color-primary-dark-2);
  --el-button-hover-text-color: #fff;
  --el-button-active-bg-color: var(--el-color-primary-dark-3);
  --el-button-active-border-color: var(--el-color-primary-dark-3);
  --el-button-active-text-color: #fff;
}

/* 深色：会话标题编辑输入框显式取页面令牌，避免继承到浅色输入框 */
.agent-chat-page.theme-dark .session-title-input :deep(.el-input__wrapper) {
  background-color: var(--ac-input-bg);
  box-shadow: 0 0 0 1px var(--ac-input-border) inset;
}

.agent-chat-page.theme-dark .session-title-input :deep(.el-input__inner) {
  color: var(--ac-text);
}

.session-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  cursor: pointer;
  margin-bottom: 4px;
  color: var(--ac-text-regular);

  &:hover {
    background: var(--ac-hover-bg);
  }

  &.active {
    background: var(--ac-active-bg);
    color: var(--el-color-primary);
  }
}

/* 深色：选中会话用中性高亮底 + 左侧主色描边，文字提亮，避免色块浑浊 */
.agent-chat-page.theme-dark .session-item.active {
  color: var(--ac-text);
  box-shadow: inset 2px 0 0 var(--el-color-primary);
}

.session-edit {
  visibility: hidden;
  cursor: pointer;
  flex-shrink: 0;
}

.session-item:hover .session-edit {
  visibility: visible;
}

.session-title-input {
  flex: 1;
}

.session-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}

/* 会话运行中：标题前呼吸圆点（与本地版保持一致：5px、警告色、1s 闪烁） */
.session-running {
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--el-color-warning);
  animation: session-running-pulse 1s ease-in-out infinite;
}

@keyframes session-running-pulse {
  0%,
  100% {
    opacity: 0.2;
  }
  50% {
    opacity: 0.9;
  }
}

/* 减少动效偏好下保持静态可见，不做呼吸动画 */
@media (prefers-reduced-motion: reduce) {
  .session-running {
    opacity: 0.55;
    animation: none;
  }
}

.session-del {
  visibility: hidden;
  cursor: pointer;
}

.session-item:hover .session-del {
  visibility: visible;
}

/* 左侧面板底部：访客信息 + 全屏切换 */
.session-footer {
  flex-shrink: 0;
  padding: 14px 16px;
  border-top: 1px solid var(--ac-border-soft);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

/* 底部操作区：主题切换 + 全屏切换，保持同尺寸与间距 */
.session-footer-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.footer-theme,
.footer-fullscreen {
  width: 14px;
  height: 14px;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition: color 0.2s;

  &:hover {
    color: var(--el-color-primary);
  }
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

.chat-header {
  height: 50px;
  flex-shrink: 0;
  background: var(--ac-surface);
  border-bottom: 1px solid var(--ac-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 20px;
  color: var(--ac-text-secondary);
  font-size: 13px;
  overflow: hidden;
}

/* 左侧面板折叠/展开按钮 */
.panel-toggle {
  flex-shrink: 0;
  font-size: 18px;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition: color 0.2s;

  &:hover {
    color: var(--el-color-primary);
  }
}

.chat-intro {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 16px;
}

/* 右上角工具面板开关 */
.tool-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--ac-text-regular);
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.tool-toggle svg {
  width: 16px;
  height: 16px;
}

.tool-toggle:hover {
  background: var(--ac-hover-bg);
  color: var(--ac-text);
}

.tool-toggle.active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

/* 会话附件选择：隐藏原生控件，由底部回形针按钮触发 */
.file-input {
  display: none;
}

.visitor-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  color: var(--ac-text-regular);
  font-size: 13px;
  outline: none;

  .visitor-icon {
    font-size: 14px;
  }

  .visitor-arrow {
    font-size: 11px;
  }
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

/* 回到底部按钮（内容列右侧悬浮，圆胶囊提升点击区域与观感） */
.scroll-to-bottom {
  position: absolute;
  right: max(26px, calc((100% - var(--chat-column-width)) / 2 + 8px));
  bottom: calc(var(--chat-input-reserve) - 24px);
  z-index: 10;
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
    box-shadow: 0 4px 14px rgba(64, 158, 255, 0.3);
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

/* 新建对话：Agent名称（大） + 介绍（中） */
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

/* 新建对话输入框：与底部输入框共用卡片样式 */
:deep(.chat-new .el-textarea__inner),
:deep(.chat-input .el-textarea__inner) {
  padding: 4px;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font-size: 14px;
}

/* 底部输入框：浮层内卡片式输入，宽度与内容列保持一致 */
.chat-input {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9;
  display: flex;
  justify-content: center;
  padding: 12px 24px 20px;
  background: linear-gradient(180deg, transparent 0%, var(--ac-surface) 32%);
  pointer-events: none;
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
    background-color 0.2s;

  &:focus-within {
    background: var(--ac-surface);
    border-color: var(--el-color-primary);
  }
}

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

/* 触屏设备无 hover：会话编辑/删除按钮常显，避免触屏无法操作 */
@media (hover: none) {
  .session-edit,
  .session-del {
    visibility: visible;
  }
}

/* --- 移动端自适应（与管理端布局一致）：会话面板浮层 + 遮罩，跨断点自动收展 --- */
@media (max-width: 992px) {
  .agent-chat-page {
    position: relative;
    /* 禁止双击/双指缩放与点击高亮，仅保留单指滚动；旧版 iOS 由脚本手势兜底 */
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

  .session-panel {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 20;
    width: 220px;
    padding-top: env(safe-area-inset-top, 0px);
    transform: translateX(0);
    transition: transform 0.28s ease;

    &.collapsed {
      /* 覆盖桌面端收窄逻辑：移动端整体滑出，保留完整面板宽度 */
      width: 220px;
      transform: translateX(-100%);
      border-right-color: transparent;
      box-shadow: none;
      pointer-events: none;
    }
  }

  .session-list,
  .chat-body {
    overscroll-behavior: contain;
  }

  .chat-panel {
    --chat-input-reserve: 150px;
  }

  .chat-header {
    height: calc(50px + env(safe-area-inset-top, 0px));
    padding: env(safe-area-inset-top, 0px) calc(12px + env(safe-area-inset-right, 0px)) 0
      calc(12px + env(safe-area-inset-left, 0px));
  }

  .chat-body {
    padding: 16px calc(12px + env(safe-area-inset-right, 0px)) 16px calc(12px + env(safe-area-inset-left, 0px));
  }

  .chat-input {
    padding: 8px calc(12px + env(safe-area-inset-right, 0px)) calc(12px + env(safe-area-inset-bottom, 0px))
      calc(12px + env(safe-area-inset-left, 0px));
  }

  /* iOS 聚焦字号小于 16px 的输入框会自动放大页面，移动端会话输入统一 16px */
  :deep(.el-textarea__inner),
  :deep(.el-input__inner) {
    font-size: 16px;
  }

  .chat-new-title {
    font-size: 22px;
  }

  .chat-new-sub {
    font-size: 15px;
  }
}

/* 平板 / 手机横屏（600~992px）：工作栏展开时侧栏改为流式占位，二者并排互不遮挡 */
@media (min-width: 600px) and (max-width: 992px) {
  .agent-chat-page.tool-open .session-panel {
    position: relative;
    top: auto;
    bottom: auto;
    left: auto;
    z-index: auto;
    width: clamp(160px, 40vw, 220px);
    transform: none;
    transition:
      width 0.25s ease,
      border-right-color 0.25s ease;
    box-shadow: none;
    pointer-events: auto;

    &.collapsed {
      width: 0;
      transform: none;
      border-right-color: transparent;
      box-shadow: none;
      pointer-events: none;
    }
  }
}

/* 访客信息弹框：访客标识 */
.visitor-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  word-break: break-all;
  color: var(--ac-text);
}

/* 关于弹框：平台介绍 */
.about-card {
  color: var(--ac-text-regular);

  h2 {
    margin: 0 0 12px;
    font-size: 20px;
    font-weight: 400;
    color: var(--ac-text);
  }

  p {
    margin: 0 0 14px;
    line-height: 1.7;
  }
}

.about-actions {
  display: flex;
  gap: 10px;
}

.about-footer {
  font-size: 13px;
  color: var(--ac-text-secondary);
}
</style>
