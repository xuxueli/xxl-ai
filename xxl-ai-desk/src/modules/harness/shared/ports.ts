/*
 * Harness 数据端口：由主进程组合根注入，Harness 只依赖接口，不反向依赖业务模块。
 *   - HarnessDataSource：读取会话、Agent、项目、供应商、SKILL、MCP 与设置；
 *   - HarnessSessionStore：会话运行相关落库（轮次、状态、摘要、记忆游标）；
 *   - HarnessEventSink：把流式、状态与交互事件交给渲染层。
 *
 * @author xuxueli 2026-11-29
 */

import type { ContextBreakdown, ModelDescriptor, ReasoningLevel } from '@modules/common/shared/model'
import type { AppLanguage } from '@modules/common/shared/i18n'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import type { AgentToolSwitches } from '@modules/plugin/agent/shared'
import type { ChatInteractionPrompt } from './interaction'
import type { MessageSource, SessionStatus } from './session'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { MemoryState } from '@modules/plugin/memory/shared'
import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'
import type { HarnessEventPayload } from './protocol'

/* 供应商运行时配置：主进程解密后交给 Harness（与 Pi Models 构建入参一致） */
export interface HarnessProviderConfig {
  /* 供应商主键 */
  id: number
  /* 供应商名 */
  name: string
  /* 接口基址 */
  baseUrl: string
  /* 解密后的访问密钥 */
  apiKey: string
  /* 附加请求头 */
  headers: Record<string, string>
  /* 是否启用（停用的供应商不可用于运行） */
  enabled: boolean
  /* 可选模型列表 */
  models: ModelDescriptor[]
  /* 关联会话 ID（供 {session} 占位替换） */
  sessionId?: number
}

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
  collaborationMode: 'ask-user' | 'autonomous'
  /* 实际生效的人机协同（定时任务会话固定自主决策） */
  effectiveCollaborationMode: 'ask-user' | 'autonomous'
  triggerType: 'manual' | 'schedule' | 'resume'
}

/* Agent 快照：只保留运行所需字段 */
export interface HarnessAgentSnapshot {
  id: number
  name: string
  systemPrompt: string
  skillIds: string[]
  mcpIds: number[]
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
export interface HarnessStoredMessage {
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
export interface HarnessProjectMessages {
  sessions: Array<{ sessionId: number; title: string; messages: HarnessStoredMessage[] }>
  total: number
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
}

/* 写入侧会话存储 */
export interface HarnessSessionStore {
  beginTurn(sessionId: number, text: string, startedAt: number): number
  replaceTurnMessages(sessionId: number, turnId: number, messages: HarnessTurnMessage[]): void
  appendTurnMessages(sessionId: number, turnId: number, messages: HarnessTurnMessage[]): void
  appendTurnNotice(sessionId: number, turnId: number, text: string): void
  updateSessionStatus(sessionId: number, status: SessionStatus): void
  updateSessionTitle(sessionId: number, title: string): void
  saveContextUsage(
    sessionId: number,
    used: number,
    window: number,
    breakdown: ContextBreakdown | null
  ): void
  getSessionSummary(sessionId: number): HarnessSummary
  listHistoryMessages(sessionId: number): HarnessStoredMessage[]
  listHistoryMessagesAfter(sessionId: number, afterId: number): HarnessStoredMessage[]
  countTurnsAfter(sessionId: number, afterId: number): number
  saveSessionSummary(sessionId: number, summary: string, lastMessageId: number): void
  listNewProjectMessages(projectId: number, since: string): HarnessProjectMessages
  saveMemory(projectId: number, content: string, lastMessageTime: string): void
  isSessionActive(sessionId: number): boolean
}

/* 事件出口：渲染层展示与交互 */
export interface HarnessEventSink {
  event(payload: HarnessEventPayload): void
  /* 推送交互面板；无可用窗口时返回 false，由 Harness 直接按拒绝结算 */
  interactionRequest(prompt: ChatInteractionPrompt): boolean
  interactionCancel(requestId: string): void
}

/* Harness 组合依赖 */
export interface HarnessDeps {
  data: HarnessDataSource
  store: HarnessSessionStore
  events: HarnessEventSink
}

