/*
 * 会话轮次编排：一轮对话的唯一入口。
 *   - 读取会话快照与数据源 → 装配上下文 → 交运行时进程执行；
 *   - 消费流式事件：快照落库、上下文分项、状态回写、事件下发；
 *   - 收尾：最终消息落库、状态结算、异步触发会话压缩与记忆生成。
 *
 * @author xuxueli 2026-11-29
 */

import { createHash } from 'crypto'
import log from 'electron-log/main'
import { translate } from '@modules/common/shared/i18n'
import { isMultimodalModel, type ContextBreakdown } from '@modules/common/shared/model'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'
import { buildAttachmentPrompt } from '@modules/common/main/utils/attachmentContent'
import { KNOWLEDGE_HIT_TEXT_MAX } from '@modules/plugin/knowledge/shared'
import type { KnowledgeDegrade, KnowledgeHit } from '@modules/plugin/knowledge/shared'
import type { SessionStatus } from '../../shared/session'
import type { HarnessEventPayload, HostEvent, RunAgentInput } from '../../shared/protocol'
import type { HarnessProviderConfig } from '../../shared/ports'
import { harnessDeps } from '../wiring'
import { buildDynamicPrompt, buildSystemPrompt } from '../content/prompt'
import { buildHistory, serializeRuntimeMessages } from '../content/serialize'
import { resolveRuntimeTarget } from '../model/target'
import { resolveSkills } from '../skill'
import { setSessionStatus } from '../session/status'
import { maybeCompressSession } from '../session/summary'
import { maybeGenerateMemory } from '../memory/trigger'
import {
  abortAgent,
  clearSessionPermissions,
  evictAgent,
  isTurnRunning,
  prepareRuntime,
  runTurnRuntime
} from '../runtime/host'
import { cancelInteractionsOf } from '../runtime/interaction'

/* 流式草稿落库间隔（毫秒）：把已生成但尚未结束的回复定期写入，进程异常时保留已输出内容 */
const DRAFT_PERSIST_INTERVAL = 3000

/* 已请求终止的会话：终止轮次不再展示/落库「调用失败」提示 */
const abortRequested = new Set<number>()
/* 已丢弃结果的会话：删除会话/清空消息后，正在运行的轮次不再回写，避免产生孤儿数据 */
const discardedSessions = new Set<number>()

/* 将底层异常翻译为可读提示：明确指向具体供应商与模型 */
function describeError(
  raw: string,
  providerName: string,
  modelId: string,
  language: string
): string {
  const message = (raw || '').trim()
  if (/api key/i.test(message)) {
    return translate(language, 'runtime.apiKeyMissing', [providerName, modelId])
  }
  return translate(language, 'runtime.callFailed', [
    modelId,
    providerName,
    message ? `：${message}` : ''
  ])
}

/* 发送事件到渲染层 */
function emit(payload: HarnessEventPayload): void {
  harnessDeps().events.event(payload)
}

/* 知识库事件 / 上下文中的单段文本截断 */
function clipKnowledgeText(value: string): string {
  return value.length > KNOWLEDGE_HIT_TEXT_MAX ? `${value.slice(0, KNOWLEDGE_HIT_TEXT_MAX)}…` : value
}

/* 知识库事件结果：命中数量 + 片段摘要 */
function knowledgeEventResult(language: string, hits: KnowledgeHit[]): string {
  if (hits.length === 0) {
    return translate(language, 'harness.knowledgeEmpty')
  }
  const lines = hits.map((hit, index) => `[${index + 1}] ${clipKnowledgeText(hit.text)}`)
  return `${translate(language, 'harness.knowledgeHit', [String(hits.length)])}\n${lines.join('\n')}`
}

/* 知识库上下文：标注来源库与文档，交由运行时拼到本轮提问前 */
function knowledgeContextText(language: string, hits: KnowledgeHit[]): string {
  if (hits.length === 0) {
    return ''
  }
  const body = hits
    .map(
      (hit, index) =>
        `[${index + 1}] ${hit.baseName} / ${hit.docName}\n${clipKnowledgeText(hit.text)}`
    )
    .join('\n\n')
  return translate(language, 'harness.knowledgeInject', [body])
}

/*
 * 知识库检索：Agent 绑定的库在本轮提问前自动检索。
 * 命中片段作为本轮提问上下文，检索过程写入工具事件；单库失败只降级提示，不阻断对话。
 */
async function retrieveTurnKnowledge(
  sessionId: number,
  turnId: number,
  kbIds: number[],
  text: string,
  language: string,
  emitEvent: (event: HostEvent) => void
): Promise<string> {
  const { data, store } = harnessDeps()
  const toolCallId = `knowledge-${turnId}`
  const searchStartedAt = Date.now()
  emitEvent({
    type: 'tool_start',
    toolCallId,
    toolName: 'search_knowledge',
    toolSource: 'rag',
    args: { query: text }
  })
  let hits: KnowledgeHit[] = []
  const degraded: KnowledgeDegrade[] = []
  try {
    const retrieval = await data.retrieveKnowledge(kbIds, text)
    hits = retrieval.hits
    degraded.push(...retrieval.degraded)
  } catch (error) {
    degraded.push({ baseName: '', message: (error as Error).message })
  }
  for (const item of degraded) {
    emitEvent({
      type: 'notice',
      message: translate(language, 'harness.knowledgeDegrade', [
        item.baseName || translate(language, 'knowledge.name'),
        item.message
      ])
    })
  }
  const durationMs = Date.now() - searchStartedAt
  const searchFailed = degraded.length > 0 && hits.length === 0
  const result = knowledgeEventResult(language, hits)
  const details = { hits, degraded }
  /* 检索先于首个模型请求：工具事件附着到首个步骤，事件流与落库保持同一份结果 */
  store.appendTurnToolEvent(sessionId, turnId, {
    toolCallId,
    toolName: 'search_knowledge',
    toolSource: 'rag',
    args: { query: text },
    result,
    details,
    isError: searchFailed,
    durationMs,
    stepNo: 1
  })
  emitEvent({
    type: 'tool_end',
    toolCallId,
    toolName: 'search_knowledge',
    isError: searchFailed,
    result,
    details,
    durationMs
  })
  return knowledgeContextText(language, hits)
}

/* 失败轮次补齐错误提示：用户提问在发送时已落库，这里只向本轮追加助手提示 */
function persistFailureTip(sessionId: number, turnId: number, tip: string, failedAt = Date.now()): void {
  const { store } = harnessDeps()
  /* 会话已删除或结果已丢弃：不再写入 */
  if (discardedSessions.has(sessionId) || !store.isSessionActive(sessionId)) {
    return
  }
  store.appendTurnMessages(sessionId, turnId, [
    {
      role: 'assistant',
      content: tip,
      data: JSON.stringify({
        role: 'assistant',
        content: [{ type: 'text', text: tip }],
        stopReason: 'error',
        errorMessage: tip,
        timestamp: failedAt
      }),
      timestamp: failedAt
    }
  ])
}

/* 应用退出导致本轮中断：追加终止备注，已完成的消息已由快照落库 */
function persistInterruptedTip(sessionId: number, turnId: number, language: string): void {
  const { store } = harnessDeps()
  if (discardedSessions.has(sessionId) || !store.isSessionActive(sessionId)) {
    return
  }
  const endedAt = Date.now()
  const note = translate(language, 'runtime.interruptedNote')
  store.appendTurnMessages(sessionId, turnId, [
    {
      role: 'assistant',
      content: note,
      data: JSON.stringify({
        role: 'assistant',
        content: [{ type: 'text', text: note, error: true }],
        stopReason: 'aborted',
        timestamp: endedAt
      }),
      timestamp: endedAt
    }
  ])
}

/* 供应商配置 → 运行时配置（附加会话 ID 供 {session} 占位替换） */
function toRunProvider(
  provider: HarnessProviderConfig,
  sessionId: number
): RunAgentInput['provider'] {
  return {
    id: provider.id,
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey ?? '',
    headers: provider.headers,
    models: provider.models,
    sessionId
  }
}

/* 会话是否仍有效（未删除且仍在数据源中） */
function sessionAlive(sessionId: number): boolean {
  const { store } = harnessDeps()
  return store.isSessionActive(sessionId)
}

/*
 * 发送一轮对话：校验运行时目标 → 组装系统指令/历史 → 交运行时进程执行 →
 * 成功后以完整上下文覆盖落库；失败则落库可读提示并下发。
 */
export async function runTurn(
  input: { sessionId: number; text: string; attachments?: WorkspaceFile[] },
  observer?: (payload: HarnessEventPayload) => void
): Promise<void> {
  const { sessionId, text } = input
  const attachments = input.attachments ?? []
  const { data, store } = harnessDeps()
  /* 事件出口：渲染层统一由组合根下发；调用方（如定时任务）可额外观察本轮事件 */
  const push = (payload: HarnessEventPayload): void => {
    emit(payload)
    observer?.(payload)
  }
  /* 本轮发送时刻：失败轮次回写时用户提问仍取此刻，避免与错误提示显示为同一时间 */
  const startedAt = Date.now()
  const settings = data.getSettings()
  const language = settings.language
  /* 同一会话已有运行中的一轮：直接下发提示，不落库错误轮次 */
  if (isTurnRunning(sessionId)) {
    push({ sessionId, type: 'error', message: translate(language, 'runtime.sessionBusy') })
    return
  }
  /* 新一轮开始：清除上一轮的终止/丢弃标记 */
  abortRequested.delete(sessionId)
  discardedSessions.delete(sessionId)
  /* 供应商/模型就绪后，错误提示统一带上「供应商 + 模型」上下文 */
  let providerName = ''
  let modelId = ''
  let contextReady = false
  /* 本轮是否已完整落库；异常兜底据此避免重复追加失败轮次 */
  let committed = false
  /* 本轮轮次 ID：用户提问落库后回填，助手 / 工具消息统一挂到该轮次 */
  let turnId = 0
  /* 本轮最后一次上下文用量：对话结束后用于判断是否触发会话压缩 */
  let roundUsage: { used: number; window: number } | null = null

  /* 本轮已完成的运行时消息快照（checkpoint 回传） */
  let roundSnapshot: unknown[] = []
  /* 终态事件缓冲：等最终落库与状态结算后再下发，避免渲染层回读到旧快照 */
  let terminalPayload: HarnessEventPayload | null = null
  /* 当前流式回复的草稿片段：只有正文 / 思考，不含未完成的工具调用 */
  const draftParts: Array<{ type: 'text' | 'thinking'; text: string }> = []
  let draftTimer: ReturnType<typeof setTimeout> | null = null
  /* 追加流式片段：同类型相邻合并，保持发生顺序 */
  const appendDraft = (type: 'text' | 'thinking', text: string): void => {
    if (!text) {
      return
    }
    const last = draftParts[draftParts.length - 1]
    if (last && last.type === type) {
      last.text += text
      return
    }
    draftParts.push({ type, text })
  }
  /* 草稿消息：与 Pi 正文 / 思考块同构，不含工具调用（避免中断后上下文出现半截工具调用） */
  const draftMessage = (): unknown => ({
    role: 'assistant',
    content: draftParts.map((part) =>
      part.type === 'text'
        ? { type: 'text', text: part.text }
        : { type: 'thinking', thinking: part.text }
    ),
    timestamp: startedAt
  })
  /*
   * 消息快照落库：运行时每完成一条消息回传本轮全部新增消息，
   * 这里按快照覆盖本轮助手 / 工具消息，进程异常时数据库保留最近一次完整内容。
   */
  const persistRound = (): void => {
    if (!turnId || discardedSessions.has(sessionId) || !sessionAlive(sessionId)) {
      return
    }
    const messages = draftParts.length > 0 ? [...roundSnapshot, draftMessage()] : roundSnapshot
    try {
      store.replaceTurnMessages(sessionId, turnId, serializeRuntimeMessages(messages, true))
    } catch (error) {
      /* 快照落库失败不阻断本轮：结束时还会按最终结果再写一次 */
      log.warn(`[chat] 轮次快照落库失败 session=${sessionId}`, error)
    }
  }
  /* 流式过程中定期落库草稿：长回复在执行中途异常时也能恢复已输出内容 */
  const scheduleDraftPersist = (): void => {
    if (draftTimer !== null) {
      return
    }
    draftTimer = setTimeout(() => {
      draftTimer = null
      persistRound()
    }, DRAFT_PERSIST_INTERVAL)
  }
  const persistCheckpoint = (messages: unknown[]): void => {
    /* 快照已包含刚完成的消息，草稿内容不再重复落库 */
    roundSnapshot = messages
    draftParts.length = 0
    persistRound()
  }
  const emitEvent = (event: HostEvent): void => {
    /* 会话已删除：迟到的流式/错误事件一律丢弃，避免渲染层重建已删会话状态 */
    if (!sessionAlive(sessionId)) {
      return
    }
    /* 快照事件只用于落库，不转发渲染层 */
    if (event.type === 'checkpoint') {
      persistCheckpoint(event.messages)
      return
    }
    /* 记录流式草稿：长回复中途异常时仍能恢复已输出内容 */
    if (event.type === 'delta') {
      appendDraft('text', event.text)
      scheduleDraftPersist()
    } else if (event.type === 'thinking') {
      appendDraft('thinking', event.text)
      scheduleDraftPersist()
    }
    /* 记录上下文用量，供本轮结束后的压缩判定与会话分项写入使用 */
    if (event.type === 'usage') {
      const { systemTokens, toolTokens, messageTokens } = event
      roundUsage = { used: event.used, window: event.window }
      const breakdown: ContextBreakdown | null =
        typeof systemTokens === 'number' &&
        typeof toolTokens === 'number' &&
        typeof messageTokens === 'number'
          ? { systemTokens, toolTokens, messageTokens }
          : null
      /* 上下文按步骤落库：usage 事件即更新会话快照 */
      store.saveContextUsage(sessionId, event.used, event.window, breakdown)
    }
    /* 运行提示 / 重试提示落库：会话观测按步骤展示，不单独计步 */
    if ((event.type === 'notice' || event.type === 'retry') && turnId) {
      store.appendTurnNotice(
        sessionId,
        turnId,
        event.message,
        event.type,
        event.type === 'notice' ? (event.status ?? 'success') : 'success'
      )
    }
    /* 终态事件（done / error）只暂存，待最终落库与状态结算后统一下发 */
    if (event.type === 'done') {
      terminalPayload = { sessionId, type: 'done' }
      return
    }
    if (event.type === 'error') {
      /* 用户已终止：错误事件转成正常结束，避免弹出「调用失败」 */
      if (abortRequested.has(sessionId)) {
        terminalPayload = { sessionId, type: 'done' }
        return
      }
      terminalPayload = {
        sessionId,
        type: 'error',
        message: contextReady
          ? describeError(event.message, providerName, modelId, language)
          : event.message
      }
      return
    }
    push({ sessionId, ...event })
  }
  /* 下发缓冲的终态事件：必须在最终落库与状态写入之后调用 */
  const flushTerminal = (): void => {
    if (!terminalPayload) {
      return
    }
    const payload = terminalPayload
    terminalPayload = null
    if (discardedSessions.has(sessionId) || !sessionAlive(sessionId)) {
      return
    }
    push(payload)
  }
  const setStatus = (status: SessionStatus): void => {
    setSessionStatus(sessionId, status)
  }

  /* 中止收尾：保留草稿并通知结束，终态与事件统一交由 finally 结算；返回 true 表示本轮已中止 */
  const settleAborted = (): boolean => {
    if (!abortRequested.has(sessionId)) {
      return false
    }
    if (draftParts.length > 0) {
      persistRound()
    }
    committed = true
    emitEvent({ type: 'done' })
    return true
  }

  /* 失败兜底：把可读错误提示落到本轮并下发，避免重载/切换会话后提示丢失 */
  const fail = (raw: string): void => {
    const tip = contextReady ? describeError(raw, providerName, modelId, language) : raw
    if (!committed && turnId) {
      /* 先把已输出的草稿落库，再追加可读错误提示 */
      if (draftParts.length > 0) {
        persistRound()
      }
      persistFailureTip(sessionId, turnId, tip, Date.now())
      committed = true
    }
    /* 先落库再写终态，保证渲染层收到 error 后回读能拿到完整结果 */
    setStatus('failed')
    /* emitEvent 在 contextReady 时会经 describeError 包装，这里传原始文案避免二次嵌套 */
    emitEvent({ type: 'error', message: raw })
  }

  try {
    const session = data.getSession(sessionId)
    if (!session) {
      emitEvent({ type: 'error', message: translate(language, 'runtime.sessionMissing') })
      return
    }
    /* 首次对话立即以提问作为会话标题并落库：不等到生成结束，避免侧栏长时间停留在「新对话」 */
    if (!session.title.trim()) {
      const title = text.trim() ? text.slice(0, 24) : attachments[0]?.name ?? ''
      if (title) {
        store.updateSessionTitle(sessionId, title)
      }
    }
    /*
     * 提问先落库，再进入模型执行：长轮次或进程异常退出时，
     * 用户已发送的内容与后续消息快照都能在重载后恢复。
     */
    turnId = store.beginTurn(sessionId, text, attachments, startedAt)
    /*
     * 轮次开始：手动发送与定时任务统一走此事件。
     * 渲染层发起的轮次已本地占位（streamingIds 去重）；主进程发起的轮次据此补建消息并接入流式。
     */
    push({ sessionId, type: 'turn-start', userText: text, startedAt })
    setStatus('running')

    /* 会话引用的供应商/模型若已删除或停用，直接提示用户重新选择，不做静默切换 */
    /* 会话必须已绑定供应商与模型，缺失直接失败，不回退全局默认 */
    const provider = session.providerId ? data.getProvider(session.providerId) : null
    const target = resolveRuntimeTarget(session, provider, language)
    if ('error' in target) {
      fail(target.error)
      return
    }
    providerName = target.provider.name
    modelId = target.modelId
    contextReady = true
    /* 模型支持多模态时图片直接内联给 LLM，否则仅传附件路径 */
    const targetModel = target.provider.models.find((item) => item.id === target.modelId)
    const multimodal = Boolean(targetModel && isMultimodalModel(targetModel))

    /* 资源权限与文件沙箱边界：会话必须绑定有效项目，禁止回退主目录造成沙箱扩大 */
    const project = session.projectId ? data.getProject(session.projectId) : null
    if (!project) {
      fail(translate(language, 'runtime.projectMissing'))
      return
    }
    const rootDir = project.path
    /* 本轮附件输入：多模态图片直接内联，其余仅附工作区路径 */
    const attachmentPrompt = buildAttachmentPrompt(text, attachments, rootDir, multimodal)

    /* 会话绑定的 Agent：创建会话时已校验存在，缺失即视为数据异常 */
    const agent = data.getAgent(session.agentId)
    if (!agent) {
      fail(translate(language, 'runtime.error.agentMissing'))
      return
    }

    /* 知识库检索：Agent 绑定的库在本轮提问前自动检索，命中片段随提问上下文下发 */
    const knowledgeContext =
      agent.kbIds.length > 0
        ? await retrieveTurnKnowledge(sessionId, turnId, agent.kbIds, text, language, emitEvent)
        : ''

    /* 技能 / MCP 清单：只取当前 Agent 选中的资源，摘要随系统提示下发，正文由 read_skill 按需读取 */
    const skills = resolveSkills(data.listSkills(), agent.skillIds)
    const mcpServers = data.listMcpServers().filter((item) => agent.mcpIds.includes(item.id))
    /* 长期记忆：全局开关开启时注入，作为可能过时的历史事实，冲突以当前指令为准 */
    /* 注意：系统提示词在会话 Agent 创建时固化，以下来源统一计入运行时指纹，变化后下一轮自动重建 */
    const memory = settings.memoryEnabled ? data.getMemoryState(project.id).content : ''
    /* 会话摘要：历史轮次压缩后的结论；已有摘要时只传摘要与上次摘要后的增量消息 */
    const summary = data.getSessionSummary(sessionId)
    const promptSources = {
      language,
      agentInstruction: agent.systemPrompt || '',
      memory,
      summary: summary.summary,
      skills,
      mcpServers,
      resourcePermission: session.resourcePermission,
      tools: agent.tools
    }
    /* 静态段作为前缀，动态记忆 / 摘要由运行时拼在内置工具清单之后，保护前缀缓存 */
    const systemPrompt = buildSystemPrompt(promptSources)
    const dynamicPrompt = buildDynamicPrompt(promptSources)
    /* 历史消息不携带 system 提示：系统指令始终取当前设置，保证旧对话也随设置变更生效 */
    /* 模型上下文与完整历史分离：有摘要时取摘要游标之后，且只取本轮开始前的消息（排除本轮提问与占位），避免重复 */
    const historyAfterId = summary.summary ? summary.lastMessageId : 0
    const historyRows = store.listHistoryMessagesAfter(sessionId, historyAfterId, multimodal, turnId)
    const history = buildHistory(historyRows, language, Boolean(summary.summary))

    /*
     * 运行时装配指纹：Agent 指令 / 记忆 / 摘要 / SKILL / MCP / 权限 / 内置工具 / 供应商任一变化，
     * 下一轮自动重建会话 Agent；配置模块只负责数据，不参与 Loop 缓存失效。
     */
    const runtimeFingerprint = createHash('sha1')
      .update(
        JSON.stringify({
          provider: target.provider,
          modelId,
          reasoningLevel: session.reasoningLevel,
          systemPrompt,
          dynamicPrompt,
          resourcePermission: session.resourcePermission,
          rootDir,
          mcpServers,
          skills,
          skillsDir: data.getSkillsDir(),
          tools: agent.tools,
          language
        })
      )
      .digest('hex')

    /* 交运行时进程执行：只下发模型上下文，结束后回传本轮新增消息供追加落库 */
    const runInput: RunAgentInput = {
      sessionId,
      turnId,
      provider: toRunProvider(target.provider, sessionId),
      modelId,
      reasoningLevel: session.reasoningLevel,
      systemPrompt,
      dynamicPrompt,
      messages: history,
      language,
      resourcePermission: session.resourcePermission,
      rootDir,
      runtimeFingerprint,
      runtimePath: data.getRuntimePath(),
      mcpRuntimePath: data.getMcpRuntimePath(),
      /* MCP：只下发 Agent 选中的服务，运行时进程按配置装配工具 */
      mcpServers,
      /* SKILL：Agent 选中的技能索引，运行时进程据此装配 read_skill */
      skills,
      /* SKILL：技能根目录，文件工具读取技能库不触发越界审批 */
      skillsDir: data.getSkillsDir(),
      /* 内置工具：由 Agent 配置决定下发的工具域 */
      tools: agent.tools,
      /* 知识库检索上下文：运行时拼到本轮提问前，不进入系统提示词 */
      knowledgeContext,
      text: attachmentPrompt.text,
      images: attachmentPrompt.images
    }
    /*
     * 运行时冷启动期间会话可能已被删除：先等进程就绪，再复核一次，
     * 避免删除后仍发起模型请求或执行工具（删除先于本轮登记时 abort 会被 worker 清掉）。
     */
    try {
      await prepareRuntime()
    } catch {
      /* 启动失败交给 runTurnRuntime 统一回报失败 */
    }
    if (discardedSessions.has(sessionId) || !sessionAlive(sessionId)) {
      emitEvent({ type: 'done' })
      return
    }
    const result = await runTurnRuntime(runInput, emitEvent)
    if (!result.ok) {
      /* 应用退出导致的中断：已完成消息已在库中，补写草稿后追加终止备注 */
      if (result.interrupted) {
        if (draftParts.length > 0) {
          persistRound()
        }
        persistInterruptedTip(sessionId, turnId, language)
        setStatus('failed')
        committed = true
        return
      }

      /* 用户主动终止期间产生的运行时异常：按中止收尾，不置 failed 也不落失败提示 */
      if (settleAborted()) {
        return
      }

      /* 运行时构建/执行异常（如模型未找到）：先落日志，再以错误消息回给用户 */
      log.error(
        `[chat] 运行时执行失败 session=${sessionId} provider=${providerName} model=${modelId}`,
        result.message
      )
      fail(result.message)
      return
    }

    /* 会话已被删除或本轮结果已被丢弃：跳过落库，避免孤儿消息 */
    if (discardedSessions.has(sessionId) || !sessionAlive(sessionId)) {
      return
    }
    /* 最终落库：按本轮完整快照覆盖助手 / 工具消息（用户提问行保持不变） */
    store.replaceTurnMessages(
      sessionId,
      turnId,
      serializeRuntimeMessages(result.messages, true)
    )

    committed = true
    /* 用户已主动终止：交由 finally 统一按 aborted 结算，不写 completed 也不触发摘要与记忆 */
    if (abortRequested.has(sessionId)) {
      return
    }

    setStatus('completed')
    /* 会话压缩异步执行：满足上下文 ≥80% / 摘要后轮次 ≥20 才真正压缩，失败不阻断对话 */
    void maybeCompressSession({ sessionId, usage: roundUsage }).catch((error) => {
      log.warn(`[chat] 会话摘要生成异常 session=${sessionId}`, error)
    })
    /* 记忆生成异步执行：失败只记日志（保留旧记忆） */
    void maybeGenerateMemory(session).catch((error) => {
      log.warn(`[chat] 记忆生成异常 session=${sessionId}`, error)
    })
  } catch (error) {
    /* 主进程侧异常（读库/落库等）：记录堆栈、清理运行时缓存并落库错误提示 */
    log.error(`[chat] 本轮执行异常 session=${sessionId}`, error)
    evictAgent(sessionId)

    /* 用户主动终止期间产生的异常：按中止收尾，不置 failed 也不落失败提示 */
    if (settleAborted()) {
      return
    }
    fail((error as Error).message)
  } finally {
    /* 本轮结束：清理会话级标记与草稿定时器，避免长期累积 */
    if (draftTimer !== null) {
      clearTimeout(draftTimer)
      draftTimer = null
    }
    /* 用户主动终止本轮：广播终止事件，供定时任务运行器区分「已终止」与「成功」 */
    if (abortRequested.has(sessionId) && sessionAlive(sessionId)) {
      setStatus('aborted')
      push({ sessionId, type: 'aborted' })
    }
    /* 终态事件在最终落库与状态结算完成后统一下发 */
    flushTerminal()
    abortRequested.delete(sessionId)
    discardedSessions.delete(sessionId)
  }
}

/* 中止指定会话的当前生成 */
export async function abortTurn(sessionId: number): Promise<void> {
  abortRequested.add(sessionId)
  /* 先移除该会话仍展示的交互面板，再通知运行时代为结算 */
  cancelInteractionsOf(sessionId)
  await abortAgent(sessionId)
}

/* 丢弃指定会话正在运行/后续回写的结果（删除会话、清空消息时调用） */
export function discardSessionTurn(sessionId: number): void {
  discardedSessions.add(sessionId)
}

/* 回传人机交互结果（唤醒运行时进程中等待的工具调用） */
export { resolveInteraction } from '../runtime/interaction'

/*
 * 会话删除 / 清空消息：由 Harness 统一完成运行时收尾。
 *   - Chat / Project 只负责数据删除，不再逐步编排 abort / evict / 清权限；
 *   - 先标记丢弃，再终止本轮，最后释放缓存与越界白名单。
 */
export async function onSessionRuntimeDiscard(sessionId: number): Promise<void> {
  discardSessionTurn(sessionId)
  await abortTurn(sessionId)
  evictAgent(sessionId)
  clearSessionPermissions(sessionId)
}
