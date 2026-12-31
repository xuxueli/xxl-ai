/*
 * 对话状态：会话列表、当前会话消息、流式生成、发送队列与事件订阅
 */

import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { api } from '@modules/common/renderer/api'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { useProviderStore } from '@modules/settings/provider/renderer'
import type { ReasoningLevel } from '@modules/common/shared/model'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'
import { DRAFT_SESSION_KEY, useToolPanelStore } from '@modules/toolPanel/toolPanel/renderer'
import { clearLastSessionId, readLastSessionId, writeLastSessionId } from '@modules/chat/renderer/store/lastSession'
import { mapAssistantEvents, mapConversation, nextLocalMessageId, appendPart, refreshContent } from '@modules/chat/renderer/store/messageMapping'
import { createChatStream } from '@modules/chat/renderer/store/stream'
import { createChatQueue } from '@modules/chat/renderer/store/queue'
import { NEW_CHAT_TITLE } from '@modules/settings/settings/shared'
import {
  type ChatEvent,
  type ChatInteractionCancel,
  type ChatInteractionPrompt,
  type InteractionResult,
  type ResourcePermission,
  type SessionDTO
} from '@modules/chat/shared'
import type { UiMessage } from '@modules/chat/renderer/types'

/* 会话与对话状态 */
export const useChatStore = defineStore('chat', () => {
  /* 会话列表（最近更新优先） */
  const sessions = ref<SessionDTO[]>([])
  /* 当前选中会话 id；空串表示处于「新建对话」草稿态 */
  const currentId = ref(0)
  /* 会话 id → 消息列表：最近会话面板同时挂载，各会话各自渲染，互不覆盖 */
  const messagesBySession = ref<Record<string, UiMessage[]>>({})
  /* 空列表常量：未加载过的会话读取时复用，避免渲染期创建响应式数据 */
  const EMPTY_MESSAGES: UiMessage[] = []
  /* 会话 id → 消息加载中标记 */
  const loadingBySession = ref<Record<number, boolean>>({})
  /* 应用启动引导中：恢复最后会话完成前保持加载态 */
  const bootstrapping = ref(true)
  /* 对话事件监听解绑函数（避免重复绑定） */
  let unbind: (() => void) | null = null
  /* 主进程发起的流式轮次（定时任务 / 立即运行）：本窗口没有发送动作，按事件补建消息 */
  const externalStreams = new Set<number>()
  /* 当前挂载中的会话面板：用于回收未展示会话的临时消息缓存 */
  const openSessionIds = new Set<number>()

  /* 读取某会话的消息列表（未加载时返回空列表） */
  function messagesOf(sessionId: number): UiMessage[] {
    return messagesBySession.value[String(sessionId)] ?? EMPTY_MESSAGES
  }

  /* 写入某会话的消息列表 */
  function setMessages(sessionId: number, list: UiMessage[]): void {
    messagesBySession.value[String(sessionId)] = list
  }

  /* 释放某会话的消息缓存：已生成结束的会话被 LRU 淘汰后释放，切回时按库重读 */
  function releaseMessages(sessionId: number): void {
    if (streamingIds.value[sessionId] || openSessionIds.has(sessionId)) {
      return
    }
    delete messagesBySession.value[String(sessionId)]
  }

  /* 标记会话面板是否挂载：挂载中的会话保留消息缓存 */
  function markSessionOpen(sessionId: number, open: boolean): void {
    if (open) {
      openSessionIds.add(sessionId)
    } else {
      openSessionIds.delete(sessionId)
    }
  }

  /* 读取某会话消息加载中标记 */
  function loadingOf(sessionId: number): boolean {
    return Boolean(loadingBySession.value[sessionId])
  }

  /* 设置某会话消息加载中标记 */
  function setLoading(sessionId: number, value: boolean): void {
    loadingBySession.value[sessionId] = value
  }

  /* 正在生成的会话集合（响应式）：支持多会话并发生成、互不阻塞 */
  const streamingIds = ref<Record<number, boolean>>({})
  /* 流式状态机：按会话写入各自消息列表 */
  const stream = createChatStream({ messagesOf, streamingIds })

  /*
   * 人机交互按会话隔离：其它会话的待响应请求不占用当前输入区，
   * 切回对应会话时再展示，避免跨会话相互影响。
   */
  const interactions = ref<Record<number, ChatInteractionPrompt[]>>({})

  /*
   * 发送队列：会话生成中提交的内容先入队，当前轮正常结束后自动发送下一条。
   * 队列按会话隔离且只驻留内存，重启即清空；停止 / 失败 / 删除时由所属流程清理。
   */
  const queue = createChatQueue({ currentId })
  /* 正在派发一轮：覆盖 done 事件已到、send Promise 尚未 resolve 的窗口 */
  const dispatching = new Set<number>()
  /* 正在驱动发送队列：防止同一会话并发派发 */
  const draining = new Set<number>()

  /* 当前会话对象（未选中为 null） */
  const currentSession = computed(
    () => sessions.value.find((item) => item.id === currentId.value) ?? null
  )

  /* 某会话是否正在生成（各会话面板据此展示停止/禁用发送） */
  function streamingOf(sessionId: number): boolean {
    return Boolean(sessionId && streamingIds.value[sessionId])
  }

  /* 某会话待响应的交互（取队首） */
  function interactionOf(sessionId: number): ChatInteractionPrompt | null {
    return interactions.value[sessionId]?.[0] ?? null
  }

  /* 某会话排队等待的交互数量 */
  function interactionCountOf(sessionId: number): number {
    return interactions.value[sessionId]?.length ?? 0
  }

  /* 会话是否被占用：生成、派发或队列驱动中任一成立 */
  function isSessionBusy(sessionId: number): boolean {
    return (
      Boolean(streamingIds.value[sessionId]) ||
      dispatching.has(sessionId) ||
      draining.has(sessionId)
    )
  }

  /*
   * 驱动发送队列：该会话空闲时逐条取出并发送，
   * 一条结束（dispatch 内部收尾）后继续下一条，直到队列为空。
   */
  async function drainQueue(sessionId: number): Promise<void> {
    if (draining.has(sessionId)) {
      return
    }
    draining.add(sessionId)
    try {
      while (!streamingIds.value[sessionId] && !dispatching.has(sessionId)) {
        const next = queue.shift(sessionId)
        if (!next) {
          break
        }
        if (currentId.value === sessionId) {
          await dispatchRound(sessionId, next.text, next.attachments)
        } else {
          await dispatchBackground(sessionId, next.text, next.attachments)
        }
      }
    } finally {
      draining.delete(sessionId)
    }
  }

  /* 当前会话上下文快照 */
  const contextUsage = computed(() => {
    const context = currentSession.value?.context
    if (!context || !context.used) {
      return null
    }
    return {
      used: context.used,
      window: context.window > 0 ? context.window : null,
      breakdown: context.breakdown
    }
  })

  /* 当前会话统计：直接消费主进程指标快照 */
  const sessionMetrics = computed(() => {
    const metrics = currentSession.value?.metrics
    if (!metrics || (metrics.turns === 0 && metrics.steps === 0)) {
      return null
    }
    return {
      turns: metrics.turns,
      steps: metrics.steps,
      modelMs: metrics.modelMs,
      toolMs: metrics.toolMs,
      outputTokens: metrics.outputTokens,
      tps: metrics.modelMs > 0 ? Math.round(metrics.outputTokens / (metrics.modelMs / 1000)) : 0
    }
  })

  /* 当前会话 Token 用量：直接消费主进程指标快照 */
  const tokenUsage = computed(() => {
    const metrics = currentSession.value?.metrics
    if (!metrics || metrics.totalTokens === 0) {
      return null
    }
    const prompt = metrics.inputTokens + metrics.cacheReadTokens + metrics.cacheWriteTokens
    return {
      total: metrics.totalTokens,
      input: metrics.inputTokens,
      cacheRead: metrics.cacheReadTokens,
      cacheWrite: metrics.cacheWriteTokens,
      output: metrics.outputTokens,
      cacheHit: prompt > 0 ? Math.round((metrics.cacheReadTokens / prompt) * 100) : null
    }
  })

  /* 加载会话列表 */
  async function loadSessions(): Promise<void> {
    sessions.value = await api.session.list()
  }

  /* 启动定位会话：优先恢复最近打开的会话（记录丢失时回落最近更新的会话）；
   * 无任何历史会话则进入新建对话页面。 */
  async function restoreLastSession(): Promise<void> {
    const lastId = readLastSessionId()
    const target = sessions.value.find((item) => item.id === lastId) || sessions.value[0]
    if (target) {
      await selectSession(target.id)
      return
    }
    startNewChat()
  }

  /* 启动引导结束：退出全局加载态（异常中断时也保证界面可用） */
  function finishBootstrap(): void {
    bootstrapping.value = false
    setLoading(currentId.value, false)
  }

  /* 记住当前会话：选中/新建会话后写入本地，供下次启动默认定位（草稿态不写入） */
  watch(currentId, (id) => {
    if (id) {
      writeLastSessionId(id)
    }
  })

  /* 重新加载会话并校正当前会话（项目级联删除后调用） */
  async function reloadSessions(): Promise<void> {
    await loadSessions()
    pruneInteractions(sessions.value.map((item) => item.id))
    queue.prune(sessions.value.map((item) => item.id))
    if (currentId.value && !sessions.value.some((item) => item.id === currentId.value)) {
      currentId.value = 0
      setMessages(0, [])
    }
  }

  /* 选择会话并加载消息 */
  async function selectSession(id: number): Promise<void> {
    currentId.value = id
    const target = sessions.value.find((item) => item.id === id)
    if (target) {
      useProjectStore().selectProject(target.projectId)
      useAgentStore().selectAgent(target.agentId)
    }
    setLoading(id, true)
    try {
      /* 已有内存消息（最近会话面板保持挂载 / 生成中缓存）：直接复用，切回无需重读 */
      const cached = messagesBySession.value[String(id)]
      if (cached) {
        return
      }
      const conversation = await api.session.conversation(id)
      /* 读取期间已切换到其它会话：丢弃本次结果，避免旧会话消息覆盖当前界面 */
      if (currentId.value !== id) {
        return
      }
      const list = mapConversation(conversation)
      /* 生成中但无内存缓存（如应用重启后）：补一个占位助手消息，使后续增量继续流入 */
      const targetId = stream.targetIdOf(id)
      if (streamingIds.value[id] && targetId && !list.some((item) => item.id === targetId)) {
        list.push({
          id: targetId,
          role: 'assistant',
          content: '',
          parts: [],
          attachments: [],
          addTime: new Date().toISOString(),
          startedAt: Date.now(),
          pending: true
        })
      }
      setMessages(id, list)
    } catch (error) {
      /* 加载失败要显式提示，避免界面只停在空态且无任何反馈 */
      ElMessage.error(t('chat.loadMessagesFailed', [(error as Error).message]))
    } finally {
      setLoading(id, false)
    }
  }

  /* 按需加载指定消息的执行事件：展开会话过程时调用，只补载该条消息的步骤数据 */
  async function loadMessageEvents(sessionId: number, messageId: number): Promise<void> {
    const list = messagesBySession.value[String(sessionId)]
    const target = list?.find((item) => item.id === messageId)
    if (!target || target.processLoaded !== false || target.processLoading) {
      return
    }
    target.processLoading = true
    try {
      const events = await api.session.messageEvents(sessionId, messageId)
      const currentList = messagesBySession.value[String(sessionId)]
      const index = currentList ? currentList.findIndex((item) => item.id === messageId) : -1
      if (index < 0) {
        return
      }
      const current = currentList[index]
      if (!current.record) {
        current.processLoaded = true
        current.processLoading = false
        return
      }
      const mapped = mapAssistantEvents(current.record, events)
      mapped.processLoading = false
      currentList[index] = mapped
    } catch (error) {
      target.processLoading = false
      ElMessage.error(t('chat.loadProcessFailed', [(error as Error).message]))
    }
  }

  /* 新建会话（归属当前选中项目与 Agent，资源权限沿用上次选择） */
  async function createSession(
    projectId?: number,
    resourcePermission?: ResourcePermission,
    agentId?: number
  ): Promise<SessionDTO> {
    const settings = useSettingsStore()
    const project = useProjectStore()
    const agent = useAgentStore()
    const provider = useProviderStore()
    const targetProjectId = projectId ?? project.currentId
    const targetAgentId = agentId ?? agent.currentId ?? agent.defaultAgent?.id ?? 0
    const defaults = settings.settings.sessionDefaults
    /* 新建前校验默认模型：供应商停用 / 模型移除时改用首个可用项并落库 */
    const target = provider.resolveSessionTarget(defaults.providerId, defaults.modelId)
    if (target.providerId !== defaults.providerId || target.modelId !== defaults.modelId) {
      await settings.saveSessionDefaults(target)
    }
    const session = await api.session.create({
      title: NEW_CHAT_TITLE,
      projectId: targetProjectId,
      agentId: targetAgentId,
      providerId: target.providerId,
      modelId: target.modelId,
      reasoningLevel: defaults.reasoningLevel,
      resourcePermission: resourcePermission ?? defaults.resourcePermission
    })
    sessions.value = [session, ...sessions.value]
    currentId.value = session.id
    setMessages(session.id, [])
    setLoading(session.id, false)
    agent.selectAgent(session.agentId)
    /* 草稿工具面板迁移给新建会话：切回该会话时保留开新对话前的面板状态 */
    useToolPanelStore().adoptDraft(session.id)
    return session
  }

  /* 进入新对话草稿态：不立即落库，首次发送时才创建会话（避免空对话被反复创建） */
  function startNewChat(): void {
    /* 允许在其它会话生成时进入新对话草稿：各会话生成状态相互独立 */
    currentId.value = 0
    setMessages(0, [])
    setLoading(0, false)
    /* 新建对话沿用上次选择的项目与 Agent；无有效选择时回落默认 */
    const project = useProjectStore()
    const agent = useAgentStore()
    if (!project.currentId) {
      project.selectDefaultProject()
    }
    if (!agent.currentId) {
      agent.selectDefaultAgent()
    }
    /* 确保草稿工具面板状态已创建（含本地持久化恢复） */
    useToolPanelStore().ensure(DRAFT_SESSION_KEY)
  }

  /* 删除会话 */
  async function removeSession(id: number): Promise<void> {
    await api.session.remove(id)
    /* 清理该会话的生成缓存、流式状态与人机交互队列 */
    stream.discard(id)
    externalStreams.delete(id)
    delete streamingIds.value[id]
    clearSessionInteractions(id)
    queue.clear(id)
    sessions.value = sessions.value.filter((item) => item.id !== id)
    /* 该会话的工具面板 / 浏览器 / 对话 UI 资源由 useSessionLifecycle 统一回收 */
    /* 清除「最后会话」记录：避免下次启动定位到已删除的会话 */
    clearLastSessionId(id)
    if (currentId.value === id) {
      currentId.value = 0
      setMessages(0, [])
      /* 优先定位有归属项目的会话（无归属的历史会话不展示） */
      const next = sessions.value.find((item) => item.projectId)
      if (next) {
        await selectSession(next.id)
      }
    }
    /* 会话已删除：释放消息缓存 */
    releaseMessages(id)
  }

  /* 重命名会话 */
  async function renameSession(id: number, title: string): Promise<void> {
    await api.session.rename(id, title)
    const target = sessions.value.find((item) => item.id === id)
    if (target) {
      target.title = title
    }
  }

  /* 选择模型：写入新建会话默认配置（下次新建对话沿用），并同步当前会话配置 */
  async function selectModel(providerId: number, modelId: string): Promise<void> {
    const settings = useSettingsStore()
    await settings.saveSessionDefaults({ providerId, modelId })
    if (!currentId.value) {
      return
    }
    const updated = await api.session.update(currentId.value, { providerId, modelId })
    const target = sessions.value.find((item) => item.id === updated.id)
    if (target) {
      target.providerId = updated.providerId
      target.modelId = updated.modelId
    }
  }

  /* 切换当前会话的推理等级：同时记住全局默认，新建对话沿用 */
  async function updateSessionReasoningLevel(reasoningLevel: ReasoningLevel): Promise<void> {
    await useSettingsStore().saveSessionDefaults({ reasoningLevel })
    if (!currentId.value) {
      return
    }
    const updated = await api.session.update(currentId.value, { reasoningLevel })
    const target = sessions.value.find((item) => item.id === updated.id)
    if (target) {
      target.reasoningLevel = updated.reasoningLevel
    }
  }

  /* 切换资源权限：记住全局默认（新建对话沿用），并同步当前会话 */
  async function updateSessionResourcePermission(resourcePermission: ResourcePermission): Promise<void> {
    await useSettingsStore().saveSessionDefaults({ resourcePermission })
    if (!currentId.value) {
      return
    }
    const updated = await api.session.update(currentId.value, { resourcePermission })
    const target = sessions.value.find((item) => item.id === updated.id)
    if (target) {
      target.resourcePermission = updated.resourcePermission
    }
  }

  /* 从任意会话队列移除指定请求 */
  function dropInteraction(requestId: string): void {
    const next = { ...interactions.value }
    let changed = false
    for (const [key, requests] of Object.entries(next)) {
      const filtered = requests.filter((item) => item.requestId !== requestId)
      if (filtered.length === requests.length) {
        continue
      }
      changed = true
      if (filtered.length > 0) {
        next[Number(key)] = filtered
      } else {
        delete next[Number(key)]
      }
    }
    if (changed) {
      interactions.value = next
    }
  }

  /* 收到交互请求：只进入所属会话队列，不打断其它会话；会话状态同步为等待确认 */
  function onInteraction(prompt: ChatInteractionPrompt): void {
    const session = sessions.value.find((item) => item.id === prompt.sessionId)
    if (session) {
      session.status = 'waiting-confirm'
    }
    const requests = interactions.value[prompt.sessionId] ?? []
    if (requests.some((item) => item.requestId === prompt.requestId)) {
      return
    }
    interactions.value = {
      ...interactions.value,
      [prompt.sessionId]: [...requests, prompt]
    }
  }

  /* 运行时主动取消：移除对应请求 */
  function onInteractionCancel(payload: ChatInteractionCancel): void {
    dropInteraction(payload.requestId)
  }

  /* 回传用户应答：先移出队列，再交主进程唤醒工具调用；会话恢复运行中 */
  function respondInteraction(requestId: string, result: InteractionResult): void {
    const pending = Object.values(interactions.value)
      .flat()
      .find((item) => item.requestId === requestId)
    const session = pending
      ? sessions.value.find((item) => item.id === pending.sessionId)
      : undefined
    if (session) {
      session.status = 'running'
    }
    dropInteraction(requestId)
    void api.chat.respondInteraction(requestId, result)
  }

  /* 清理会话的交互队列（删除会话时调用） */
  function clearSessionInteractions(sessionId: number): void {
    if (!interactions.value[sessionId]) {
      return
    }
    const next = { ...interactions.value }
    delete next[sessionId]
    interactions.value = next
  }

  /* 清理已不存在会话的交互（项目级联删除等不经过 removeSession 的场景） */
  function pruneInteractions(validSessionIds: number[]): void {
    const valid = new Set(validSessionIds)
    const stale = Object.keys(interactions.value).filter((id) => !valid.has(Number(id)))
    if (stale.length === 0) {
      return
    }
    const next = { ...interactions.value }
    for (const id of stale) {
      delete next[Number(id)]
    }
    interactions.value = next
  }

  /*
   * 外部轮次开始：本窗口未发起发送（定时任务 / 立即运行），按事件补建用户消息与占位助手消息，
   * 并接入流式状态机，使思考 / 工具 / 正文与手动对话一致地实时渲染。
   * 复用会话已有历史：本轮消息追加在历史之后，不能让生成期间的界面只剩本轮两条。
   */
  function startExternalRound(event: Extract<ChatEvent, { type: 'turn-start' }>): void {
    const sessionId = event.sessionId
    /* 本窗口发起的轮次已在 send() 中占位并登记，忽略重复事件 */
    if (streamingIds.value[sessionId]) {
      return
    }
    const startedAt = event.startedAt ?? Date.now()
    const addTime = new Date(startedAt).toISOString()
    /* 已有消息（最近会话缓存 / 正在查看的会话）：保留历史，仅追加本轮 */
    const shown = messagesBySession.value[String(sessionId)]
    /* 有历史就接着写；没有则先放本轮两条，稍后按库补齐 */
    const list: UiMessage[] = shown && shown.length > 0 ? [...shown] : []
    const hasHistory = list.length > 0
    const userMessage: UiMessage = {
      id: nextLocalMessageId(),
      role: 'user',
      content: event.userText ?? '',
      parts: [],
      attachments: [],
      addTime
    }
    const assistantMessage: UiMessage = {
      id: nextLocalMessageId(),
      role: 'assistant',
      content: '',
      parts: [],
      attachments: [],
      addTime,
      startedAt,
      pending: true
    }
    list.push(userMessage, assistantMessage)
    externalStreams.add(sessionId)
    streamingIds.value[sessionId] = true
    setMessages(sessionId, list)
    stream.beginRound(sessionId, assistantMessage.id)
    /* 无内存历史（未打开过该会话）：补读库内历史，避免进入会话时只剩本轮两条 */
    if (!hasHistory) {
      void loadExternalHistory(sessionId, list, assistantMessage.id)
    }
  }

  /*
   * 补齐外部轮次的历史：用户消息在 turn-start 之前已落库，
   * 因此历史只取最后一条用户消息之前的部分，再拼到本轮消息之前。
   */
  async function loadExternalHistory(
    sessionId: number,
    round: UiMessage[],
    assistantId: number
  ): Promise<void> {
    try {
      const conversation = await api.session.conversation(sessionId)
      /* 读取期间轮次已结束或被新一轮取代：放弃补齐，避免写回已失效的消息数组 */
      if (stream.targetIdOf(sessionId) !== assistantId) {
        return
      }
      const all = mapConversation(conversation)
      let end = all.length
      for (let index = all.length - 1; index >= 0; index -= 1) {
        if (all[index].role === 'user') {
          end = index
          break
        }
      }
      const history = all.slice(0, end)
      if (history.length === 0) {
        return
      }
      /* 历史拼到本轮之前：缓存与界面共用同一数组，后续增量继续写入助理占位消息 */
      setMessages(sessionId, [...history, ...round])
    } catch (error) {
      /* 历史补齐失败不阻断本轮流式：保留已展示的本轮内容并提示 */
      ElMessage.error(t('chat.loadMessagesFailed', [(error as Error).message]))
    }
  }

  /*
   * 外部轮次结束：落定缓冲并按库回读真实消息；非当前会话直接释放内存缓存。
   * 与手动发送的收尾保持一致（手动路径在 send() 的 finally 中完成）。
   */
  async function finishExternalRound(sessionId: number): Promise<void> {
    if (!externalStreams.delete(sessionId)) {
      return
    }
    const assistantId = stream.targetIdOf(sessionId)
    if (assistantId) {
      stream.flush(sessionId)
      if (messagesBySession.value[String(sessionId)]) {
        await reloadStoredMessages(sessionId, assistantId)
      }
      stream.completeRound(sessionId, assistantId)
      /* 未挂载会话（纯后台定时任务）：本轮结束后释放临时消息缓存，避免无限堆积 */
      releaseMessages(sessionId)
    }
    try {
      await loadSessions()
    } catch {
      /* 会话列表刷新失败不覆盖当前对话界面 */
    }
    /* 外部轮次结束：若存在发送队列，继续自动出队 */
    void drainQueue(sessionId)
  }

  /* 绑定事件监听（幂等） */
  function bind(): void {
    if (unbind) {
      return
    }
    unbind = api.chat.onEvent((event) => {
      /* 会话状态：Loop 状态唯一来源，收到即刷新侧栏与会话状态条 */
      if (event.type === 'status') {
        const session = sessions.value.find((item) => item.id === event.sessionId)
        if (session && event.status) {
          session.status = event.status
        }
        /* 终态在持久化后下发：刷新已缓存会话的消息，避免停在旧快照 */
        if (
          event.status === 'completed' ||
          event.status === 'failed' ||
          event.status === 'aborted'
        ) {
          void refreshStoredMessages(event.sessionId)
        }
        return
      }
      /* 轮次开始：本窗口发起的忽略，主进程发起的补建消息并接入流式 */
      if (event.type === 'turn-start') {
        startExternalRound(event)
        return
      }
      stream.handleEvent(event)
      /* 本轮失败：清空该会话发送队列，避免连续失败后自动续跑 */
      if (event.type === 'error') {
        queue.clear(event.sessionId)
      }
      /* 轮次结束：外部轮次收尾，回读落库结果与真实消息 id */
      if (event.type === 'done' || event.type === 'error') {
        void finishExternalRound(event.sessionId)
      }
    })
    api.chat.onInteraction(onInteraction)
    api.chat.onInteractionCancel(onInteractionCancel)
    /* 后台（定时任务）创建 / 变更会话：刷新列表，保留当前会话与交互队列 */
    api.session.onChanged(() => {
      void reloadSessions()
    })
    /* 指标快照：主进程按步骤推送，直接覆盖会话缓存 */
    api.session.onMetrics((payload) => {
      const session = sessions.value.find((item) => item.id === payload.sessionId)
      if (!session) {
        return
      }
      session.metrics = payload.metrics
      session.context = payload.context
    })
  }

  /* 发送失败：提示并在当前流式助手气泡内追加可读错误 */
  function reportSendError(sessionId: number, assistantId: number, error: string): void {
    const tip = t('chat.sendFailed', [error])
    ElMessage.error(tip)
    const assistant = stream.assistantOf(sessionId)
    if (assistant && stream.targetIdOf(sessionId) === assistantId) {
      appendPart(assistant, { type: 'text', text: tip, error: true })
      refreshContent(assistant)
      assistant.error = true
    }
  }

  /* 刷新已缓存会话的落库消息：终态推送在持久化之后触发，覆盖外部轮次与后台缓存 */
  async function refreshStoredMessages(sessionId: number): Promise<void> {
    const key = String(sessionId)
    if (!messagesBySession.value[key]) {
      return
    }
    try {
      const conversation = await api.session.conversation(sessionId)
      /* 读取期间缓存已释放：不重新写回，避免堆积未挂载会话的消息 */
      if (!messagesBySession.value[key]) {
        return
      }
      setMessages(sessionId, mapConversation(conversation))
    } catch {
      /* 刷新失败保留当前界面，下次进入会话时按库重读 */
    }
  }

  /* 回读持久化消息：失败时保留内存内容并提示，避免界面被清空 */
  async function reloadStoredMessages(sessionId: number, assistantId: number): Promise<void> {
    try {
      const conversation = await api.session.conversation(sessionId)
      if (stream.targetIdOf(sessionId) === assistantId) {
        setMessages(sessionId, mapConversation(conversation))
      }
    } catch (error) {
      ElMessage.error(t('chat.loadMessagesFailed', [(error as Error).message]))
    }
  }

  /* 附件经 IPC 前转为纯对象：Vue 响应式代理不可被结构化克隆 */
  function plainAttachments(files: WorkspaceFile[]): WorkspaceFile[] {
    return files.map((file) => ({
      name: file.name,
      path: file.path,
      size: file.size,
      kind: file.kind
    }))
  }

  /*
   * 提交入口：空闲时直接发起新一轮；会话生成 / 派发中则加入发送队列，
   * 等当前轮结束由 drainQueue 自动发送（不打断进行中的轮次）。
   */
  async function submit(
    text: string,
    resourcePermission?: ResourcePermission,
    attachments: WorkspaceFile[] = []
  ): Promise<void> {
    const content = text.trim()
    if (!content && attachments.length === 0) {
      return
    }
    /* 新建对话草稿态：首次发送时才创建会话 */
    if (!currentId.value) {
      /* 强要求：新建会话必须先选择项目与 Agent */
      if (!useProjectStore().currentId || !useAgentStore().currentId) {
        return
      }
      await createSession(undefined, resourcePermission)
      await dispatchRound(currentId.value, content, attachments)
      return
    }
    const sessionId = currentId.value
    /* 会话占用：入队，不打断当前轮 */
    if (isSessionBusy(sessionId)) {
      queue.enqueue(sessionId, content, attachments)
      return
    }
    await dispatchRound(sessionId, content, attachments)
  }

  /* 当前会话发起一轮：乐观追加用户 / 助手消息并驱动流式 */
  async function dispatchRound(
    sessionId: number,
    content: string,
    attachments: WorkspaceFile[] = []
  ): Promise<void> {
    dispatching.add(sessionId)
    try {
      /* 首条消息：本地立即把会话标题更新为提问摘要，侧栏无需等待生成完成（后端亦同步落库） */
      const session = sessions.value.find((item) => item.id === sessionId)
      if (session && !session.title.trim()) {
        session.title = content.slice(0, 24) || attachments[0]?.name || ''
      }

      const assistantMessage: UiMessage = {
        id: nextLocalMessageId(),
        role: 'assistant',
        content: '',
        parts: [],
        attachments: [],
        addTime: new Date().toISOString(),
        startedAt: Date.now(),
        pending: true
      }

      /* 确保会话消息数组已创建（新建会话后首次发送） */
      if (!messagesBySession.value[String(sessionId)]) {
        setMessages(sessionId, [])
      }
      const list = messagesOf(sessionId)
      list.push({
        id: nextLocalMessageId(),
        role: 'user',
        content,
        parts: [],
        attachments,
        addTime: new Date().toISOString()
      })
      list.push(assistantMessage)
      streamingIds.value[sessionId] = true
      /* 开始本轮：登记流式目标（消息写入当前会话自己的数组） */
      stream.beginRound(sessionId, assistantMessage.id)

      let sendError = ''
      try {
        await api.chat.send({ sessionId, text: content, attachments: plainAttachments(attachments) })
      } catch (error) {
        sendError = (error as Error).message
      } finally {
        stream.flush(sessionId)
        delete streamingIds.value[sessionId]
        /* 本轮是否仍为该会话的当前流（避免被同一会话的新一轮取代） */
        const active = stream.targetIdOf(sessionId) === assistantMessage.id
        const assistant = stream.assistantOf(sessionId)
        if (assistant) {
          assistant.pending = false
        }
        if (sendError) {
          /* 发送失败：清空该会话队列，不再自动续跑 */
          queue.clear(sessionId)
          reportSendError(sessionId, assistantMessage.id, sendError)
        }
        /* 失败轮次未落库，回读会覆盖错误气泡；仅成功时刷新持久化结果 */
        if (active && !sendError) {
          await reloadStoredMessages(sessionId, assistantMessage.id)
        }
        /* 本轮结束：内存缓存让位于持久化结果，后续切换按库回读 */
        stream.completeRound(sessionId, assistantMessage.id)
        /* 已不在最近面板中的会话：释放消息缓存 */
        releaseMessages(sessionId)
        try {
          await loadSessions()
        } catch {
          /* 会话列表刷新失败不覆盖当前对话界面 */
        }
      }
    } finally {
      dispatching.delete(sessionId)
      /* 本轮结束：若存在发送队列，继续自动出队 */
      void drainQueue(sessionId)
    }
  }

  /*
   * 后台会话发起一轮：不构造本地消息，由主进程 turn-start 事件走外部轮次链路补建，
   * 正常结束后由 finishExternalRound 触发下一次出队。
   */
  async function dispatchBackground(
    sessionId: number,
    content: string,
    attachments: WorkspaceFile[] = []
  ): Promise<void> {
    dispatching.add(sessionId)
    try {
      await api.chat.send({ sessionId, text: content, attachments: plainAttachments(attachments) })
    } catch (error) {
      /* 发送失败：清空该会话队列，不再自动续跑 */
      queue.clear(sessionId)
      ElMessage.error(t('chat.sendFailed', [(error as Error).message]))
    } finally {
      dispatching.delete(sessionId)
    }
  }

  /* 删除指定消息：按轮次收敛后回读消息，避免遗留同轮助手/工具片段 */
  async function removeMessages(ids: number[]): Promise<void> {
    const sessionId = currentId.value
    if (!sessionId || ids.length === 0) {
      return
    }
    await api.session.removeMessages(sessionId, ids)
    try {
      const conversation = await api.session.conversation(sessionId)
      setMessages(sessionId, mapConversation(conversation))
    } catch (error) {
      ElMessage.error(t('chat.loadMessagesFailed', [(error as Error).message]))
    }
  }

  /* 中断生成：清空当前会话发送队列并终止当前轮（停止即停止，不再自动续跑） */
  async function abort(): Promise<void> {
    if (currentId.value) {
      const sessionId = currentId.value
      queue.clear(sessionId)
      await api.chat.abort(sessionId)
    }
  }

  return {
    sessions,
    currentId,
    messagesOf,
    releaseMessages,
    markSessionOpen,
    streamingOf,
    isSessionBusy,
    loadingOf,
    bootstrapping,
    currentSession,
    contextUsage,
    sessionMetrics,
    tokenUsage,
    interactionOf,
    interactionCountOf,
    currentQueue: queue.currentQueue,
    respondInteraction,
    loadSessions,
    reloadSessions,
    restoreLastSession,
    finishBootstrap,
    selectSession,
    loadMessageEvents,
    createSession,
    startNewChat,
    removeSession,
    renameSession,
    selectModel,
    updateSessionReasoningLevel,
    updateSessionResourcePermission,
    removeMessages,
    removeQueued: queue.remove,
    submit,
    abort,
    bind
  }
})
