/*
 * Harness 数据端口：由主进程组合根注入，Harness 只依赖接口，不反向依赖业务模块。
 *   - HarnessDataSource：读取会话、Agent、项目、供应商、SKILL、MCP 与设置；
 *   - HarnessSessionStore：会话运行相关落库（轮次、状态、摘要、记忆游标）；
 *   - HarnessEventSink：把流式、状态与交互事件交给渲染层。
 *
 * @author xuxueli 2026-11-29
 */

import type { ContextBreakdown, ReasoningLevel } from '@modules/common/shared/model'
import type { AppLanguage } from '@modules/common/shared/i18n'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'
import type { AgentToolSwitches } from '@modules/plugin/agent/shared'
import type { ChatInteractionPrompt } from './interaction'
import type { MessageSource, SessionStatus } from './session'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { MemoryState } from '@modules/plugin/memory/shared'
import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'
import type { KnowledgeRetrieval } from '@modules/plugin/knowledge/shared'
import type { HarnessEventPayload } from './protocol'
import type { HarnessProviderConfig } from './provider'
import type { ToolSource } from './event'

/* 供应商运行时配置由 Harness 单一定义，这里保持端口出口 */
export type { HarnessProviderConfig } from './provider'

/* 会话快照：Harness 运行一轮所需的会话属性 */
export interface HarnessSessionSnapshot {
  id: number
  title: string
  projectId: number
  agentId: number
  providerId: number
  modelId: string
  reasoningLevel: ReasoningLevel
  resourcePermission: ResourcePermission
}

/* Agent 快照：只保留运行所需字段 */
export interface HarnessAgentSnapshot {
  id: number
  name: string
  systemPrompt: string
  skillIds: string[]
  mcpIds: number[]
  kbIds: number[]
  tools: AgentToolSwitches
}

/* 项目快照：沙箱根 */
export interface HarnessProjectSnapshot {
  id: number
  path: string
}

/* Harness 读取设置的子集 */
export interface HarnessSettings {
  language: AppLanguage
  memoryEnabled: boolean
  sessionDefaults: {
    providerId: number
    modelId: string
  }
}

/* 会话摘要 */
export interface HarnessSummary {
  summary: string
  lastMessageId: number
}

/* 已持久化消息（内容只保留正文预览，data 为 Pi 原始 JSON） */
export interface HistoryMessage {
  id: number
  sessionId: number
  /* 所属持久化消息 ID：摘要游标使用 */
  messageId: number
  role: string
  source: MessageSource | null
  content: string
  data: string
  addTime: string
}

/* 待写入消息 */
export interface HarnessTurnMessage {
  role: string
  content: string
  data: string
  timestamp?: number
  source?: MessageSource | null
}

/* 项目内按会话分组的增量消息（记忆生成用） */
export interface ProjectMessageGroup {
  /* 会话 ID（记忆写入前校验来源会话是否仍存在） */
  sessionId: number
  /* 会话标题 */
  title: string
  /* 晚于游标的消息 */
  messages: HistoryMessage[]
}

/* 项目增量消息集合 */
export interface ProjectMessages {
  /* 按会话分组 */
  sessions: ProjectMessageGroup[]
  /* 总消息数 */
  total: number
  /* 本次读取到的最新消息时间（下次生成游标） */
  lastMessageTime: string
}

/* 读取侧数据源 */
export interface HarnessDataSource {
  getSession(sessionId: number): HarnessSessionSnapshot | null
  getSessionSummary(sessionId: number): HarnessSummary
  getAgent(agentId: number): HarnessAgentSnapshot | null
  getProject(projectId: number): HarnessProjectSnapshot | null
  getProvider(providerId: number): HarnessProviderConfig | null
  getMemoryState(projectId: number): MemoryState
  listSkills(): SkillRuntimeConfig[]
  listMcpServers(): McpRuntimeConfig[]
  getSettings(): HarnessSettings
  getRuntimePath(): string
  getMcpRuntimePath(): string
  getSkillsDir(): string
  /* 检索 Agent 关联的知识库：命中片段与单库降级原因 */
  retrieveKnowledge(baseIds: number[], query: string): Promise<KnowledgeRetrieval>
}

/* 主进程预执行的工具事件：不来自运行时快照，由 Harness 直接落库 */
export interface TurnToolEventInput {
  toolCallId: string
  toolName: string
  toolSource: ToolSource
  toolLabel?: string
  args?: unknown
  result?: string
  details?: unknown
  isError?: boolean
  durationMs?: number
  stepNo?: number
}

/* 写入侧会话存储 */
export interface HarnessSessionStore {
  beginTurn(
    sessionId: number,
    text: string,
    attachments: WorkspaceFile[],
    startedAt: number
  ): number
  replaceTurnMessages(sessionId: number, turnId: number, messages: HarnessTurnMessage[]): void
  appendTurnMessages(sessionId: number, turnId: number, messages: HarnessTurnMessage[]): void
  appendTurnNotice(
    sessionId: number,
    turnId: number,
    text: string,
    eventType?: 'notice' | 'retry',
    status?: 'success' | 'aborted' | 'error'
  ): void
  /* 追加主进程预执行的工具事件（如知识库检索） */
  appendTurnToolEvent(sessionId: number, turnId: number, input: TurnToolEventInput): void
  updateSessionStatus(sessionId: number, status: SessionStatus): void
  updateSessionTitle(sessionId: number, title: string): void
  saveContextUsage(
    sessionId: number,
    used: number,
    window: number,
    breakdown: ContextBreakdown | null
  ): void
  getSessionSummary(sessionId: number): HarnessSummary
  listHistoryMessages(sessionId: number): HistoryMessage[]
  listHistoryMessagesAfter(
    sessionId: number,
    afterId: number,
    multimodal?: boolean,
    beforeId?: number
  ): HistoryMessage[]
  countTurnsAfter(sessionId: number, afterId: number): number
  saveSessionSummary(sessionId: number, summary: string, lastMessageId: number): void
  listNewProjectMessages(projectId: number, since: string): ProjectMessages
  saveMemory(projectId: number, content: string, lastMessageTime: string): void
  isSessionActive(sessionId: number): boolean
}

/* 事件出口：渲染层展示与交互 */
export interface HarnessEventSink {
  event(payload: HarnessEventPayload): void
  /* 推送交互面板；无可用窗口时返回 false，由 Harness 直接按取消结算 */
  interactionRequest(prompt: ChatInteractionPrompt): boolean
  interactionCancel(requestId: string): void
}

/* Harness 组合依赖 */
export interface HarnessDeps {
  data: HarnessDataSource
  store: HarnessSessionStore
  events: HarnessEventSink
}
