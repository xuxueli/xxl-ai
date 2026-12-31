/*
 * 会话与消息服务：管理会话、消息（用户输入 / 助手最终输出）与执行事件。
 *   - 消息只保留用户输入与助手最终输出；
 *   - 模型请求、工具调用写入 desk_message_event；
 *   - 历史与渲染直接从消息 + 事件读取，不保留旧消息形状兼容层。
 * @author xuxueli 2026-12-05
 */

import { and, asc, count, desc, eq, gt, inArray, lt } from 'drizzle-orm'
import { stat } from 'fs/promises'
import { basename, relative, resolve } from 'path'
import { getDb, reclaimDatabaseSpaceIfNeeded } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { assertInside } from '@modules/common/main/utils/pathGuard'
import { fileKindOf } from '@modules/common/shared/fileTypes'
import { buildAttachmentPrompt } from '@modules/common/main/utils/attachmentContent'
import { messageEventTable, messageTable, sessionTable } from '@modules/chat/main/schema'
import { disposeTerminalsBySession } from '@modules/toolPanel/terminal/main'
import { getProject } from '@modules/plugin/project/main'
import { getAgentById } from '@modules/plugin/agent/main'
import { getSettings } from '@modules/settings/settings/main'
import { NEW_CHAT_TITLE } from '@modules/settings/settings/shared'
import { DEFAULT_REASONING_LEVEL, normalizeReasoningLevel } from '@modules/common/shared/model'
import type { UsageLike } from '@modules/common/shared/model'
import {
  DEFAULT_RESOURCE_PERMISSION,
  DEFAULT_SESSION_COLLABORATION_MODE,
  DEFAULT_SESSION_RUN_MODE,
  messageStatusOf,
  normalizeMessageStatus,
  normalizeResourcePermission,
  normalizeSessionCollaborationMode,
  normalizeSessionRunMode,
  normalizeSessionStatus,
  normalizeSessionTriggerType,
  resolveSessionCollaborationMode
} from '@modules/chat/shared'
import {
  EMPTY_SESSION_CONTEXT,
  EMPTY_SESSION_METRICS,
  serializeSessionContext,
  serializeSessionMetrics
} from '@modules/chat/shared'
import type {
  HistoryMessage,
  MessageSource,
  MessageStatus,
  MessageStatusSource,
  ProjectMessageGroup,
  ProjectMessages,
  SessionConversation,
  SessionDTO,
  SessionMessagePage,
  SessionMessagePageQuery,
  SessionStatus,
  StoredMessage,
  StoredMessageEvent,
  ToolSource,
  TurnToolEventInput,
  WorkspaceFile
} from '@modules/chat/shared'
import {
  aggregateMessageEvents,
  applyMessageAggregateDelta,
  emitSessionMetrics,
  ensureSessionMetrics,
  increaseTurnCount,
  rebuildSessionMetrics,
  sessionMetricsOfRow
} from './metricsService'

type SessionRow = typeof sessionTable.$inferSelect
type MessageRow = typeof messageTable.$inferSelect
type EventRow = typeof messageEventTable.$inferSelect

/* 行 → 会话 DTO */
function toSessionDTO(row: SessionRow): SessionDTO {
  const triggerType = normalizeSessionTriggerType(row.triggerType)
  const { metrics, context } = sessionMetricsOfRow(row)
  return {
    id: row.id,
    title: row.title,
    projectId: row.projectId,
    agentId: row.agentId,
    providerId: row.providerId,
    modelId: row.modelId,
    reasoningLevel: normalizeReasoningLevel(row.reasoningLevel),
    resourcePermission: normalizeResourcePermission(row.resourcePermission),
    triggerType,
    scheduleTaskId: row.scheduleTaskId,
    collaborationMode: resolveSessionCollaborationMode({
      triggerType,
      collaborationMode: normalizeSessionCollaborationMode(row.collaborationMode)
    }),
    runMode: normalizeSessionRunMode(row.runMode),
    status: normalizeSessionStatus(row.status),
    metrics,
    context,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 解析消息附件 JSON：非法行级数据回落为空数组，避免整条消息读取失败 */
function parseAttachments(raw: string): WorkspaceFile[] {
  try {
    const value = JSON.parse(raw || '[]') as unknown
    if (!Array.isArray(value)) {
      return []
    }
    return value.filter((item): item is WorkspaceFile => {
      if (!item || typeof item !== 'object') {
        return false
      }
      const file = item as WorkspaceFile
      return typeof file.name === 'string' && typeof file.path === 'string'
    })
  } catch {
    return []
  }
}

/* 行 → 消息 DTO */
function toMessageDTO(row: MessageRow): StoredMessage {
  const status =
    row.status === 'running' || row.status === 'completed'
      ? row.status
      : normalizeMessageStatus(row.status)
  return {
    id: row.id,
    sessionId: row.sessionId,
    parentMessageId: row.parentMessageId,
    role: row.role,
    source: row.source,
    visible: row.visible === 1,
    status,
    content: row.content,
    attachments: parseAttachments(row.attachmentsJson),
    error: row.error,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 行 → 事件 DTO */
function toEventDTO(row: EventRow): StoredMessageEvent {
  return {
    id: row.id,
    sessionId: row.sessionId,
    messageId: row.messageId,
    eventType: row.eventType as StoredMessageEvent['eventType'],
    status: row.status as StoredMessageEvent['status'],
    stepNo: row.stepNo,
    llmData: row.llmData,
    toolData: row.toolData,
    tokenData: row.tokenData,
    notice: row.notice,
    error: row.error,
    durationMs: row.durationMs,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 按主键读取会话 */
export function getSession(id: number): SessionDTO | null {
  if (!id) {
    return null
  }
  const row = getDb().select().from(sessionTable).where(eq(sessionTable.id, id)).get()
  return row ? toSessionDTO(row) : null
}

/* 会话列表 */
export function listSessions(): SessionDTO[] {
  const rows = getDb().select().from(sessionTable).all()
  return rows.map(toSessionDTO).sort((a, b) => b.updateTime.localeCompare(a.updateTime))
}

/* 按项目查询会话（最近更新优先，仅返回该项目下会话） */
export function listSessionsByProject(projectId: number): SessionDTO[] {
  if (!projectId) {
    return []
  }
  const rows = getDb()
    .select()
    .from(sessionTable)
    .where(eq(sessionTable.projectId, projectId))
    .all()
  return rows.map(toSessionDTO).sort((a, b) => b.updateTime.localeCompare(a.updateTime))
}

/* 校验会话归属项目 */
function assertProject(projectId: number): void {
  if (!projectId || !getProject(projectId)) {
    throw new Error(t('runtime.error.sessionProjectRequired'))
  }
}

/* 校验 Agent */
function assertAgent(agentId: number): number {
  if (!agentId) {
    throw new Error(t('runtime.error.sessionAgentRequired'))
  }
  const agent = getAgentById(agentId)
  if (!agent) {
    throw new Error(t('runtime.error.agentMissing'))
  }
  return agent.id
}

/* 创建会话 */
export function createSession(input: Omit<Partial<SessionDTO>, 'id'> = {}): SessionDTO {
  const db = getDb()
  const projectId = input.projectId ?? 0
  assertProject(projectId)
  const agentId = assertAgent(input.agentId ?? 0)
  const now = new Date().toISOString()
  const triggerType = normalizeSessionTriggerType(input.triggerType)
  const record = {
    title: input.title || NEW_CHAT_TITLE,
    projectId,
    agentId,
    providerId: input.providerId ?? 0,
    modelId: input.modelId || '',
    reasoningLevel: normalizeReasoningLevel(input.reasoningLevel ?? DEFAULT_REASONING_LEVEL),
    resourcePermission: normalizeResourcePermission(
      input.resourcePermission ?? DEFAULT_RESOURCE_PERMISSION
    ),
    triggerType,
    scheduleTaskId: input.scheduleTaskId ?? 0,
    collaborationMode: resolveSessionCollaborationMode({
      triggerType,
      collaborationMode: normalizeSessionCollaborationMode(
        input.collaborationMode ?? DEFAULT_SESSION_COLLABORATION_MODE
      )
    }),
    runMode: normalizeSessionRunMode(input.runMode ?? DEFAULT_SESSION_RUN_MODE),
    status: normalizeSessionStatus(input.status),
    summary: '',
    summaryLastMessageId: 0,
    summaryUpdateTime: '',
    metricsJson: serializeSessionMetrics({ ...EMPTY_SESSION_METRICS }),
    contextJson: serializeSessionContext({ ...EMPTY_SESSION_CONTEXT }),
    addTime: now,
    updateTime: now
  }
  const inserted = db
    .insert(sessionTable)
    .values(record)
    .returning({ id: sessionTable.id })
    .get()
  return toSessionDTO({ id: inserted.id, ...record })
}

/* 更新会话 */
export function updateSession(id: number, patch: Partial<SessionDTO>): SessionDTO {
  const db = getDb()
  const existing = id ? db.select().from(sessionTable).where(eq(sessionTable.id, id)).get() : undefined
  if (!existing) {
    throw new Error(t('runtime.sessionMissing'))
  }
  const record: SessionRow = {
    ...existing,
    title: patch.title ?? existing.title,
    providerId: patch.providerId ?? existing.providerId,
    modelId: patch.modelId ?? existing.modelId,
    reasoningLevel: normalizeReasoningLevel(patch.reasoningLevel ?? existing.reasoningLevel),
    resourcePermission: normalizeResourcePermission(
      patch.resourcePermission ?? existing.resourcePermission
    ),
    collaborationMode:
      existing.triggerType === 'schedule'
        ? 'autonomous'
        : normalizeSessionCollaborationMode(patch.collaborationMode ?? existing.collaborationMode),
    runMode: normalizeSessionRunMode(patch.runMode ?? existing.runMode),
    updateTime: new Date().toISOString()
  }
  db.update(sessionTable).set(record).where(eq(sessionTable.id, existing.id)).run()
  return toSessionDTO(record)
}

/* 写入会话状态 */
export function updateSessionStatus(sessionId: number, status: SessionStatus): void {
  if (!sessionId) {
    return
  }
  getDb()
    .update(sessionTable)
    .set({ status: normalizeSessionStatus(status) })
    .where(eq(sessionTable.id, sessionId))
    .run()
}

/* 启动结算遗留状态 */
export function settleInterruptedSessions(): void {
  const now = new Date().toISOString()
  getDb()
    .update(sessionTable)
    .set({ status: 'failed' })
    .where(inArray(sessionTable.status, ['running', 'waiting-confirm']))
    .run()
  getDb()
    .update(messageEventTable)
    .set({ status: 'aborted', endedAt: now, updateTime: now })
    .where(eq(messageEventTable.status, 'running'))
    .run()
  getDb()
    .update(messageTable)
    .set({ status: 'error', endedAt: now, updateTime: now })
    .where(eq(messageTable.status, 'running'))
    .run()
}

/* 已删除会话 ID */
const removedSessionIds = new Set<number>()

/* 会话是否已删除 */
export function isSessionRemoved(id: number): boolean {
  return removedSessionIds.has(id)
}

/* 删除会话 */
export function deleteSession(id: number): void {
  if (!id) {
    return
  }
  getDb().transaction((tx) => {
    tx.delete(messageEventTable).where(eq(messageEventTable.sessionId, id)).run()
    tx.delete(messageTable).where(eq(messageTable.sessionId, id)).run()
    tx.delete(sessionTable).where(eq(sessionTable.id, id)).run()
  })
  removedSessionIds.add(id)
  disposeTerminalsBySession(String(id))
  reclaimDatabaseSpaceIfNeeded()
}

/* 会话消息（按 id 升序） */
export function listMessages(sessionId: number): StoredMessage[] {
  if (!sessionId) {
    return []
  }
  return getDb()
    .select()
    .from(messageTable)
    .where(eq(messageTable.sessionId, sessionId))
    .orderBy(asc(messageTable.id))
    .all()
    .map(toMessageDTO)
}

/* 指定消息的执行事件（按 id 升序）：展开会话过程时按需异步加载 */
export function listMessageEvents(sessionId: number, messageId: number): StoredMessageEvent[] {
  if (!sessionId || !messageId) {
    return []
  }
  return getDb()
    .select()
    .from(messageEventTable)
    .where(
      and(eq(messageEventTable.sessionId, sessionId), eq(messageEventTable.messageId, messageId))
    )
    .orderBy(asc(messageEventTable.id))
    .all()
    .map(toEventDTO)
}

/* 会话正文消息：进入会话只读消息，不查询执行事件步骤 */
export function getConversation(sessionId: number): SessionConversation {
  /* 打开会话时校验指标水位，落后则重建并推送 */
  ensureSessionMetrics(sessionId)
  return { messages: listMessages(sessionId) }
}

/* 会话消息分页：按消息 ID 正序，每页默认 20 条，仅返回正文不查询事件 */
export function getConversationMessages(query: SessionMessagePageQuery): SessionMessagePage {
  const sessionId = Number(query.sessionId) || 0
  const pageSize = Math.min(Math.max(Math.trunc(Number(query.pageSize)) || 20, 1), 100)
  if (!sessionId) {
    return { messages: [], total: 0, page: 1, pageSize }
  }
  const db = getDb()
  const total =
    db
      .select({ value: count() })
      .from(messageTable)
      .where(eq(messageTable.sessionId, sessionId))
      .get()?.value ?? 0
  const maxPage = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), maxPage)
  const messages = db
    .select()
    .from(messageTable)
    .where(eq(messageTable.sessionId, sessionId))
    .orderBy(asc(messageTable.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all()
    .map(toMessageDTO)
  return { messages, total, page, pageSize }
}

/* 解析事件 JSON */
function parseJson<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

/* 历史重建所需的最小事件字段 */
type HistoryEventRow = Pick<
  EventRow,
  'id' | 'sessionId' | 'eventType' | 'llmData' | 'toolData' | 'durationMs' | 'endedAt' | 'addTime'
>

/* 事件 → 模型历史消息 */
function historyOfEvent(event: HistoryEventRow, messageId: number): HistoryMessage | null {
  if (event.eventType === 'model') {
    const llm = parseJson<{ response?: unknown }>(event.llmData)
    const response = typeof llm?.response === 'string' ? llm.response : ''
    if (!response) {
      return null
    }
    /* 原始响应即 Pi assistant 消息，历史直接复用 */
    const raw = parseJson<{ content?: Array<{ type?: string; text?: string }> }>(response)
    const content = Array.isArray(raw?.content)
      ? raw.content
          .filter((part) => part.type === 'text')
          .map((part) => part.text ?? '')
          .join('')
      : ''
    return {
      id: event.id,
      sessionId: event.sessionId,
      messageId,
      role: 'assistant',
      source: null,
      content,
      data: response,
      addTime: event.endedAt || event.addTime
    }
  }
  if (event.eventType === 'tool') {
    const tool = parseJson<{
      toolCallId?: unknown
      result?: unknown
      isError?: unknown
      details?: unknown
    }>(event.toolData)
    const toolCallId = String(tool?.toolCallId ?? '')
    if (!toolCallId) {
      return null
    }
    const result = String(tool?.result ?? '')
    return {
      id: event.id,
      sessionId: event.sessionId,
      messageId,
      role: 'toolResult',
      source: null,
      content: result,
      data: JSON.stringify({
        role: 'toolResult',
        toolCallId,
        content: [{ type: 'text', text: result }],
        isError: Boolean(tool?.isError),
        details: tool?.details,
        durationMs: event.durationMs
      }),
      addTime: event.endedAt || event.addTime
    }
  }
  return null
}

/* 构建运行时历史（不含助手最终输出回退） */
function buildHistory(
  sessionId: number,
  afterMessageId: number,
  multimodal = false,
  beforeMessageId = 0
): HistoryMessage[] {
  if (!sessionId) {
    return []
  }
  const db = getDb()
  const session = db.select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  const projectRoot = session ? getProject(session.projectId)?.path ?? '' : ''

  /* 窗口开区间 (afterMessageId, beforeMessageId)：下界为摘要游标，上界排除本轮提问与占位 */
  const conditions = [eq(messageTable.sessionId, sessionId)]
  if (afterMessageId > 0) {
    conditions.push(gt(messageTable.id, afterMessageId))
  }
  if (beforeMessageId > 0) {
    conditions.push(lt(messageTable.id, beforeMessageId))
  }

  const messages = db
    .select()
    .from(messageTable)
    .where(conditions.length === 1 ? conditions[0] : and(...conditions))
    .orderBy(asc(messageTable.id))
    .all()
  const result: HistoryMessage[] = []
  for (const message of messages) {
    if (message.role === 'user') {
      const prompt = buildAttachmentPrompt(
        message.content,
        parseAttachments(message.attachmentsJson),
        projectRoot,
        multimodal
      )
      result.push({
        id: message.id,
        sessionId: message.sessionId,
        messageId: message.id,
        role: 'user',
        source: message.source,
        content: prompt.text,
        data: JSON.stringify({
          role: 'user',
          content: [{ type: 'text', text: prompt.text }, ...prompt.images],
          source: message.source ?? undefined
        }),
        addTime: message.addTime
      })
      continue
    }
    if (message.role !== 'assistant') {
      continue
    }
    const events = db
      .select({
        id: messageEventTable.id,
        sessionId: messageEventTable.sessionId,
        eventType: messageEventTable.eventType,
        llmData: messageEventTable.llmData,
        toolData: messageEventTable.toolData,
        durationMs: messageEventTable.durationMs,
        endedAt: messageEventTable.endedAt,
        addTime: messageEventTable.addTime
      })
      .from(messageEventTable)
      .where(eq(messageEventTable.messageId, message.id))
      .orderBy(asc(messageEventTable.id))
      .all()
    for (const event of events) {
      const item = historyOfEvent(event, message.id)
      if (item) {
        result.push(item)
      }
    }
  }
  return result
}

/* 运行时历史 */
export function listHistoryMessages(sessionId: number): HistoryMessage[] {
  return buildHistory(sessionId, 0)
}

/* 摘要之后的历史：multimodal=true 时将图片附件转为 image 内容块；beforeId 为可选上界 */
export function listHistoryMessagesAfter(
  sessionId: number,
  afterId: number,
  multimodal = false,
  beforeId = 0
): HistoryMessage[] {
  return buildHistory(sessionId, afterId, multimodal, beforeId)
}

/* 会话摘要状态 */
export interface SessionSummaryState {
  summary: string
  lastMessageId: number
  updateTime: string
}

/* 读取会话摘要 */
export function getSessionSummary(sessionId: number): SessionSummaryState {
  if (!sessionId) {
    return { summary: '', lastMessageId: 0, updateTime: '' }
  }
  const row = getDb().select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
  return {
    summary: row?.summary ?? '',
    lastMessageId: row?.summaryLastMessageId ?? 0,
    updateTime: row?.summaryUpdateTime ?? ''
  }
}

/* 写入会话摘要 */
export function saveSessionSummary(
  sessionId: number,
  summary: string,
  lastMessageId: number
): SessionSummaryState {
  const db = getDb()
  const existing = sessionId
    ? db.select().from(sessionTable).where(eq(sessionTable.id, sessionId)).get()
    : undefined
  if (!existing) {
    throw new Error(t('runtime.sessionMissing'))
  }
  const updateTime = new Date().toISOString()
  db.update(sessionTable)
    .set({ summary, summaryLastMessageId: lastMessageId, summaryUpdateTime: updateTime })
    .where(eq(sessionTable.id, sessionId))
    .run()
  return { summary, lastMessageId, updateTime }
}

/* 清空会话摘要 */
export function clearSessionSummary(sessionId: number): void {
  if (!sessionId) {
    return
  }
  getDb()
    .update(sessionTable)
    .set({ summary: '', summaryLastMessageId: 0, summaryUpdateTime: '' })
    .where(eq(sessionTable.id, sessionId))
    .run()
}

/* 摘要游标之后的真实用户轮次 */
export function countTurnsAfter(sessionId: number, afterId: number): number {
  if (!sessionId) {
    return 0
  }
  const condition = and(
    eq(messageTable.sessionId, sessionId),
    eq(messageTable.role, 'user'),
    eq(messageTable.visible, 1),
    gt(messageTable.id, afterId)
  )
  return getDb().select({ value: count() }).from(messageTable).where(condition).get()?.value ?? 0
}

/* 项目下的会话 ID 集合 */
export function listSessionIdsByProject(projectId: number): number[] {
  if (!projectId) {
    return []
  }
  return getDb()
    .select({ id: sessionTable.id })
    .from(sessionTable)
    .where(eq(sessionTable.projectId, projectId))
    .all()
    .map((row) => row.id)
}

/* Agent 下的会话 ID 集合 */
export function listSessionIdsByAgent(agentId: number): number[] {
  if (!agentId) {
    return []
  }
  return getDb()
    .select({ id: sessionTable.id })
    .from(sessionTable)
    .where(eq(sessionTable.agentId, agentId))
    .all()
    .map((row) => row.id)
}

/* 各 Agent 绑定会话数 */
export function countSessionsByAgents(): Record<number, number> {
  const rows = getDb()
    .select({ agentId: sessionTable.agentId, value: count() })
    .from(sessionTable)
    .groupBy(sessionTable.agentId)
    .all()
  return Object.fromEntries(rows.map((row) => [row.agentId, row.value]))
}

/* 项目内晚于游标的消息：按会话分组，供长期记忆生成 */
export function listNewProjectMessages(
  projectId: number,
  lastMessageTime: string
): ProjectMessages {
  const db = getDb()
  if (!projectId) {
    return { sessions: [], total: 0, lastMessageTime }
  }
  const sessions = db
    .select({ id: sessionTable.id, title: sessionTable.title })
    .from(sessionTable)
    .where(eq(sessionTable.projectId, projectId))
    .all()
  let total = 0
  let cursor = lastMessageTime
  const groups: ProjectMessageGroup[] = []
  for (const item of sessions) {
    const messages = listHistoryMessages(item.id).filter(
      (message) => !lastMessageTime || message.addTime > lastMessageTime
    )
    if (messages.length === 0) {
      continue
    }
    total += messages.length
    const last = messages[messages.length - 1]
    if (last.addTime > cursor) {
      cursor = last.addTime
    }
    groups.push({ sessionId: item.id, title: item.title, messages })
  }
  groups.sort((a, b) => (a.messages[0]?.addTime ?? '').localeCompare(b.messages[0]?.addTime ?? ''))
  return { sessions: groups, total, lastMessageTime: cursor }
}

/* 轮次消息输入 */
export interface TurnMessageInput {
  role: string
  content: string
  data: string
  timestamp?: number
  source?: MessageSource | null
}

/* 原始消息结构 */
interface RawMessage {
  role?: string
  content?: Array<{
    type?: string
    text?: string
    id?: string
    name?: string
    arguments?: unknown
  }>
  stopReason?: string
  errorMessage?: string
  toolCallId?: string
  toolName?: string
  isError?: boolean
  usage?: UsageLike
  details?: unknown
  durationMs?: number
  timestamp?: number
  /* 模型请求 trace：仅用于落库 llm_data，不进入模型历史 */
  requestTrace?: unknown
}

/* 安全解析 */
function parseRaw(data: string): RawMessage | null {
  try {
    return JSON.parse(data) as RawMessage
  } catch {
    return null
  }
}

/* 观测请求体中的图片占位：剥离图片 base64，避免历史截图随每步请求重复落库 */
const IMAGE_TRACE_PLACEHOLDER = '[image omitted]'

/*
 * 净化落库的模型请求体：仅替换 messages 中 image 块的 base64，保留类型与 MIME，
 * 与开发者模式开关统一在 llm_data 构造处处理；解析失败时保留原文避免丢观测数据。
 */
function sanitizeTraceRequest(request: unknown): string {
  if (typeof request !== 'string' || !request) {
    return ''
  }
  try {
    const payload = JSON.parse(request) as { messages?: unknown }
    if (!payload || !Array.isArray(payload.messages)) {
      return request
    }
    const messages = payload.messages.map((message) => {
      const record = message as { content?: unknown } | null
      if (!record || !Array.isArray(record.content)) {
        return message
      }
      if (!record.content.some((part) => (part as { type?: string } | null)?.type === 'image')) {
        return message
      }
      return {
        ...record,
        content: record.content.map((part) => {
          const block = part as { type?: string } | null
          return block?.type === 'image' ? { ...block, data: IMAGE_TRACE_PLACEHOLDER } : part
        })
      }
    })
    return JSON.stringify({ ...payload, messages })
  } catch {
    return request
  }
}

/* 状态归一 */
function statusOfData(role: string, data: string): MessageStatus | '' {
  if (role !== 'assistant') {
    return ''
  }
  const raw = parseRaw(data) as MessageStatusSource | null
  return raw ? messageStatusOf({ ...raw, role }) : ''
}

/* 时间归一 */
function addTimeOf(timestamp: number | undefined, now: string): string {
  return typeof timestamp === 'number' && Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString()
    : now
}

type Db = ReturnType<typeof getDb>
type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0]

/* usage → token_data */
function tokenDataOf(usage: UsageLike | undefined): string {
  if (!usage) {
    return '{}'
  }
  const input = Number(usage.input) || 0
  const cacheRead = Number(usage.cacheRead) || 0
  const cacheWrite = Number(usage.cacheWrite) || 0
  const output = Number(usage.output) || 0
  const reasoning = Number((usage as { reasoning?: number }).reasoning) || 0
  const total = Number(usage.totalTokens) || input + cacheRead + cacheWrite + output
  return JSON.stringify({ input, cacheRead, cacheWrite, output, reasoning, total })
}

/* 模型事件状态 */
function eventStatusOf(raw: RawMessage | null): StoredMessageEvent['status'] {
  const status = raw ? messageStatusOf({ ...raw, role: 'assistant' }) : 'error'
  if (status === 'aborted') {
    return 'aborted'
  }
  return status === 'success' ? 'success' : 'error'
}

/* 本轮助手消息 */
function assistantMessageOf(tx: DbTx, sessionId: number, turnId: number): MessageRow | undefined {
  return tx
    .select()
    .from(messageTable)
    .where(
      and(
        eq(messageTable.sessionId, sessionId),
        eq(messageTable.parentMessageId, turnId),
        eq(messageTable.role, 'assistant')
      )
    )
    .orderBy(desc(messageTable.id))
    .get()
}

/* 本轮已使用的最大步骤号：缺失事件按 0 处理 */
function maxStepNoOf(tx: DbTx, sessionId: number, messageId: number): number {
  return tx
    .select({ stepNo: messageEventTable.stepNo })
    .from(messageEventTable)
    .where(
      and(
        eq(messageEventTable.sessionId, sessionId),
        eq(messageEventTable.messageId, messageId)
      )
    )
    .all()
    .reduce((max, event) => Math.max(max, event.stepNo), 0)
}

/* 写入 / 更新模型事件 */
function upsertModelEvent(
  tx: DbTx,
  sessionId: number,
  messageId: number,
  stepNo: number,
  message: TurnMessageInput,
  raw: RawMessage
): void {
  const now = new Date().toISOString()
  const durationMs = Number(raw.durationMs) || 0
  const startedAt =
    typeof raw.timestamp === 'number' ? new Date(raw.timestamp).toISOString() : now
  const endedAt =
    typeof raw.timestamp === 'number'
      ? new Date(raw.timestamp + durationMs).toISOString()
      : now
  const trace = (raw.requestTrace ?? null) as {
    providerId?: unknown
    modelId?: unknown
    contextWindow?: unknown
    httpStatus?: unknown
    request?: unknown
    contextBreakdown?: unknown
  } | null
  /* llm_data 保留原始请求 / 原始响应；思考、正文、工具调用统一由原始响应派生 */
  const responseRaw = parseRaw(message.data)
  if (responseRaw) {
    delete (responseRaw as Record<string, unknown>).requestTrace
  }
  const response = responseRaw ? JSON.stringify(responseRaw) : message.data
  /* 观测属性 request 体积大：仅开发者模式开启时存储并剥离图片 base64，关闭时置空 */
  const developerMode = getSettings().developerMode
  const llmData = JSON.stringify({
    providerId: Number(trace?.providerId) || 0,
    modelId: typeof trace?.modelId === 'string' ? trace.modelId : '',
    httpStatus: Number(trace?.httpStatus) || 0,
    request: developerMode ? sanitizeTraceRequest(trace?.request) : '',
    response,
    contextWindow: Number(trace?.contextWindow) || 0,
    contextBreakdown: trace?.contextBreakdown ?? null
  })
  const tokenData = tokenDataOf(raw.usage)
  const status = eventStatusOf(raw)
  const existing = tx
    .select()
    .from(messageEventTable)
    .where(
      and(
        eq(messageEventTable.sessionId, sessionId),
        eq(messageEventTable.messageId, messageId),
        eq(messageEventTable.eventType, 'model'),
        eq(messageEventTable.stepNo, stepNo)
      )
    )
    .get()
  if (existing) {
    tx.update(messageEventTable)
      .set({
        status,
        llmData,
        tokenData,
        durationMs,
        startedAt,
        endedAt,
        error: raw.errorMessage ?? '',
        updateTime: now
      })
      .where(eq(messageEventTable.id, existing.id))
      .run()
    return
  }
  tx.insert(messageEventTable)
    .values({
      sessionId,
      messageId,
      eventType: 'model',
      status,
      stepNo,
      llmData,
      tokenData,
      durationMs,
      startedAt,
      endedAt,
      error: raw.errorMessage ?? '',
      addTime: now,
      updateTime: now
    })
    .run()
}

/* 写入 / 更新工具事件 */
function upsertToolEvent(
  tx: DbTx,
  sessionId: number,
  messageId: number,
  stepNo: number,
  message: TurnMessageInput,
  raw: RawMessage,
  toolArgs: Map<string, unknown>
): void {
  const now = new Date().toISOString()
  const toolCallId = String(raw.toolCallId ?? '')
  if (!toolCallId) {
    return
  }
  const details = raw.details as
    | { source?: unknown; server?: unknown; tool?: unknown; title?: unknown }
    | undefined
  const server = typeof details?.server === 'string' ? details.server : ''
  const title = typeof details?.title === 'string' ? details.title : ''
  const detailTool = typeof details?.tool === 'string' ? details.tool : ''
  /* 工具名优先取原始消息里的注册名（MCP 已带 mcp_ 前缀），缺失时回落到结构化结果 */
  const toolName =
    typeof raw.toolName === 'string' && raw.toolName ? raw.toolName : detailTool || title
  /* 工具来源由工具实现显式标记，不再从名称推断 */
  const toolSource: ToolSource = details?.source === 'mcp' ? 'mcp' : 'builtin'
  const toolLabel =
    toolSource === 'mcp' && server ? `${server} · ${title || detailTool}` : ''
  const toolData = JSON.stringify({
    toolCallId,
    toolName,
    toolSource,
    toolLabel,
    args: toolArgs.get(toolCallId),
    result: message.content,
    isError: Boolean(raw.isError),
    details: raw.details
  })
  const durationMs = Number(raw.durationMs) || 0
  const startedAt =
    typeof raw.timestamp === 'number' ? new Date(raw.timestamp).toISOString() : now
  const endedAt =
    typeof raw.timestamp === 'number'
      ? new Date(raw.timestamp + durationMs).toISOString()
      : now
  const tools = tx
    .select()
    .from(messageEventTable)
    .where(
      and(
        eq(messageEventTable.sessionId, sessionId),
        eq(messageEventTable.messageId, messageId),
        eq(messageEventTable.eventType, 'tool')
      )
    )
    .all()
  const existing = tools.find((item) => {
    const tool = parseRawTool(item.toolData)
    return tool?.toolCallId === toolCallId
  })
  if (existing) {
    tx.update(messageEventTable)
      .set({
        status: raw.isError ? 'error' : 'success',
        toolData,
        durationMs,
        endedAt,
        updateTime: now
      })
      .where(eq(messageEventTable.id, existing.id))
      .run()
    return
  }
  tx.insert(messageEventTable)
    .values({
      sessionId,
      messageId,
      eventType: 'tool',
      status: raw.isError ? 'error' : 'success',
      stepNo,
      toolData,
      durationMs,
      startedAt,
      endedAt,
      addTime: now,
      updateTime: now
    })
    .run()
}

/* 解析工具事件 */
function parseRawTool(value: string): { toolCallId?: string } | null {
  try {
    return JSON.parse(value) as { toolCallId?: string }
  } catch {
    return null
  }
}

/* 按快照同步事件与助手最终输出 */
function syncTurnSnapshot(
  tx: DbTx,
  sessionId: number,
  assistant: MessageRow,
  messages: TurnMessageInput[]
): void {
  const now = new Date().toISOString()
  let stepNo = 0
  let lastAssistant: TurnMessageInput | undefined
  /* 工具参数：来自模型响应的 toolCall，按 toolCallId 回填到工具事件 */
  const toolArgs = new Map<string, unknown>()
  for (const message of messages) {
    const raw = parseRaw(message.data)
    if (message.role === 'assistant') {
      lastAssistant = message
      if (raw) {
        for (const part of raw.content ?? []) {
          if (part.type === 'toolCall' && part.id) {
            toolArgs.set(part.id, part.arguments)
          }
        }
      }
      /* 草稿与运行期错误备注都不是真实模型响应，不生成步骤 */
      const draft =
        !raw?.requestTrace &&
        !raw?.stopReason &&
        !raw?.errorMessage &&
        !raw?.usage &&
        typeof raw?.durationMs !== 'number'
      const modelResponse =
        Boolean(raw?.requestTrace) || Boolean(raw?.usage) || typeof raw?.durationMs === 'number'
      if (raw && !draft && modelResponse) {
        stepNo += 1
        upsertModelEvent(tx, sessionId, assistant.id, stepNo, message, raw)
      }
      continue
    }
    if (message.role === 'toolResult' && raw) {
      upsertToolEvent(tx, sessionId, assistant.id, stepNo, message, raw, toolArgs)
    }
  }
  if (!lastAssistant) {
    return
  }
  const raw = parseRaw(lastAssistant.data)
  const status = statusOfData('assistant', lastAssistant.data)
  /* 草稿快照没有终态信息：保持 running，避免流式期间被标记成功 */
  const draft =
    !raw?.requestTrace &&
    !raw?.stopReason &&
    !raw?.errorMessage &&
    !raw?.usage &&
    typeof raw?.durationMs !== 'number'
  const durationMs = Number(raw?.durationMs) || 0
  const endedAt =
    typeof raw?.timestamp === 'number'
      ? new Date(raw.timestamp + durationMs).toISOString()
      : now
  /* 截断说明只写消息 error 字段，不改原始 stopReason，避免被状态归一连成 error */
  const errorText =
    status === 'truncated'
      ? raw?.errorMessage || t('runtime.truncatedNote')
      : raw?.errorMessage ?? ''
  tx.update(messageTable)
    .set({
      content: lastAssistant.content,
      status: draft ? assistant.status : status || assistant.status,
      error: errorText,
      endedAt: draft ? assistant.endedAt : endedAt,
      updateTime: now
    })
    .where(eq(messageTable.id, assistant.id))
    .run()
}

/* 校验并归一上传附件：只接受当前会话项目目录内的真实文件 */
export async function validateSessionAttachments(
  sessionId: number,
  attachments: WorkspaceFile[] | undefined
): Promise<WorkspaceFile[]> {
  if (!attachments || attachments.length === 0) {
    return []
  }
  const session = getSession(sessionId)
  if (!session) {
    throw new Error(t('runtime.sessionMissing'))
  }
  const project = getProject(session.projectId)
  if (!project) {
    throw new Error(t('runtime.error.projectMissing'))
  }
  const result: WorkspaceFile[] = []
  for (const item of attachments) {
    const target = resolve(item.path)
    assertInside(project.path, target)
    const info = await stat(target)
    if (!info.isFile()) {
      continue
    }
    result.push({
      name: item.name || basename(target),
      path: target,
      size: info.size,
      kind: fileKindOf(target)
    })
  }
  return result
}

/* 立即落库用户提问与助手占位，返回轮次 ID（用户消息 ID） */
export function startTurn(
  sessionId: number,
  text: string,
  attachments: WorkspaceFile[],
  timestamp: number
): number {
  const db = getDb()
  const now = new Date().toISOString()
  const addTime = addTimeOf(timestamp, now)
  const turnId = db.transaction((tx) => {
    const inserted = tx
      .insert(messageTable)
      .values({
        sessionId,
        parentMessageId: 0,
        role: 'user',
        source: null,
        visible: 1,
        status: 'completed',
        content: text,
        attachmentsJson: JSON.stringify(attachments),
        startedAt: addTime,
        endedAt: addTime,
        addTime,
        updateTime: now
      })
      .run()
    const id = Number(inserted.lastInsertRowid)
    tx.insert(messageTable)
      .values({
        sessionId,
        parentMessageId: id,
        role: 'assistant',
        source: null,
        visible: 1,
        status: 'running',
        content: '',
        startedAt: addTime,
        addTime,
        updateTime: now
      })
      .run()
    increaseTurnCount(tx, sessionId)
    return id
  })
  emitSessionMetrics(sessionId)
  return turnId
}

/* 覆盖本轮助手最终输出并同步事件 */
export function replaceTurnMessages(
  sessionId: number,
  turnId: number,
  messages: TurnMessageInput[]
): void {
  if (!sessionId || !turnId) {
    return
  }
  const db = getDb()
  db.transaction((tx) => {
    const assistant = assistantMessageOf(tx, sessionId, turnId)
    if (!assistant) {
      return
    }
    const before = aggregateMessageEvents(tx, sessionId, assistant.id)
    syncTurnSnapshot(tx, sessionId, assistant, messages)
    const after = aggregateMessageEvents(tx, sessionId, assistant.id)
    applyMessageAggregateDelta(tx, sessionId, before, after)
  })
  emitSessionMetrics(sessionId)
}

/* 追加失败 / 终止提示 */
export function appendTurnMessages(
  sessionId: number,
  turnId: number,
  messages: TurnMessageInput[]
): void {
  if (!sessionId || !turnId || messages.length === 0) {
    return
  }
  const db = getDb()
  const now = new Date().toISOString()
  db.transaction((tx) => {
    const assistant = assistantMessageOf(tx, sessionId, turnId)
    if (!assistant) {
      return
    }
    const before = aggregateMessageEvents(tx, sessionId, assistant.id)
    const appended = messages.map((item) => item.content).filter(Boolean).join('\n\n')
    const last = messages[messages.length - 1]
    const raw = parseRaw(last.data)
    const status = statusOfData('assistant', last.data)
    /* 终态错误独立成步骤：沿用当前最大步骤号顺延，避免依赖渲染层补号 */
    const stepNo = maxStepNoOf(tx, sessionId, assistant.id) + 1
    if (appended) {
      tx.update(messageTable)
        .set({
          content: assistant.content ? `${assistant.content}\n\n${appended}` : appended,
          status: status || assistant.status,
          error: raw?.errorMessage ?? assistant.error,
          endedAt: now,
          updateTime: now
        })
        .where(eq(messageTable.id, assistant.id))
        .run()
    }
    tx.insert(messageEventTable)
      .values({
        sessionId,
        messageId: assistant.id,
        eventType: 'error',
        status: status === 'aborted' ? 'aborted' : 'error',
        stepNo,
        error: appended || raw?.errorMessage || '',
        startedAt: now,
        endedAt: now,
        addTime: now,
        updateTime: now
      })
      .run()
    const after = aggregateMessageEvents(tx, sessionId, assistant.id)
    applyMessageAggregateDelta(tx, sessionId, before, after)
  })
  emitSessionMetrics(sessionId)
}

/* 追加工具事件：用于主进程预执行、不来自运行时快照的工具（如知识库检索） */
export function appendTurnToolEvent(
  sessionId: number,
  turnId: number,
  input: TurnToolEventInput
): void {
  if (!sessionId || !turnId || !input.toolCallId) {
    return
  }
  const db = getDb()
  const now = new Date().toISOString()
  const durationMs = Math.max(0, Math.round(input.durationMs ?? 0))
  const endedAt = Date.now()
  const startedAt = new Date(endedAt - durationMs).toISOString()
  const toolData = JSON.stringify({
    toolCallId: input.toolCallId,
    toolName: input.toolName,
    toolSource: input.toolSource,
    toolLabel: input.toolLabel ?? '',
    args: input.args,
    result: input.result ?? '',
    isError: Boolean(input.isError),
    details: input.details
  })
  db.transaction((tx) => {
    const assistant = assistantMessageOf(tx, sessionId, turnId)
    if (!assistant) {
      return
    }
    const before = aggregateMessageEvents(tx, sessionId, assistant.id)
    tx.insert(messageEventTable)
      .values({
        sessionId,
        messageId: assistant.id,
        eventType: 'tool',
        status: input.isError ? 'error' : 'success',
        stepNo: input.stepNo ?? 0,
        toolData,
        durationMs,
        startedAt,
        endedAt: new Date(endedAt).toISOString(),
        addTime: now,
        updateTime: now
      })
      .run()
    const after = aggregateMessageEvents(tx, sessionId, assistant.id)
    applyMessageAggregateDelta(tx, sessionId, before, after)
  })
  emitSessionMetrics(sessionId)
}

/* 追加运行提示 / 重试提示：附着在最新模型步骤下，不单独计步 */
export function appendTurnNotice(
  sessionId: number,
  turnId: number,
  text: string,
  eventType: 'notice' | 'retry' = 'notice',
  status: StoredMessageEvent['status'] = 'success'
): void {
  if (!sessionId || !turnId || !text.trim()) {
    return
  }
  const db = getDb()
  const now = new Date().toISOString()
  db.transaction((tx) => {
    const assistant = assistantMessageOf(tx, sessionId, turnId)
    if (!assistant) {
      return
    }
    const before = aggregateMessageEvents(tx, sessionId, assistant.id)
    const stepNo = maxStepNoOf(tx, sessionId, assistant.id)
    tx.insert(messageEventTable)
      .values({
        sessionId,
        messageId: assistant.id,
        eventType,
        status,
        stepNo,
        notice: text,
        startedAt: now,
        endedAt: now,
        addTime: now,
        updateTime: now
      })
      .run()
    const after = aggregateMessageEvents(tx, sessionId, assistant.id)
    applyMessageAggregateDelta(tx, sessionId, before, after)
  })
  emitSessionMetrics(sessionId)
}

/* 删除消息：用户消息整轮删除，助手消息仅删自身与事件 */
export function deleteMessages(sessionId: number, ids: number[]): void {
  if (!sessionId || ids.length === 0) {
    return
  }
  const db = getDb()
  const targets = db
    .select()
    .from(messageTable)
    .where(and(eq(messageTable.sessionId, sessionId), inArray(messageTable.id, ids)))
    .all()
  if (targets.length === 0) {
    return
  }
  const deleteIds = new Set<number>()
  for (const target of targets) {
    deleteIds.add(target.id)
    if (target.role === 'user') {
      const assistants = db
        .select({ id: messageTable.id })
        .from(messageTable)
        .where(
          and(
            eq(messageTable.sessionId, sessionId),
            eq(messageTable.parentMessageId, target.id),
            eq(messageTable.role, 'assistant')
          )
        )
        .all()
      for (const assistant of assistants) {
        deleteIds.add(assistant.id)
      }
    }
  }
  const summary = getSessionSummary(sessionId)
  if (summary.summary && [...deleteIds].some((id) => id <= summary.lastMessageId)) {
    clearSessionSummary(sessionId)
  }
  db.transaction((tx) => {
    tx.delete(messageEventTable)
      .where(
        and(
          eq(messageEventTable.sessionId, sessionId),
          inArray(messageEventTable.messageId, [...deleteIds])
        )
      )
      .run()
    tx.delete(messageTable)
      .where(and(eq(messageTable.sessionId, sessionId), inArray(messageTable.id, [...deleteIds])))
      .run()
  })
  rebuildSessionMetrics(sessionId)
}
