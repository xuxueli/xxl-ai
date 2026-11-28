/*
 * Harness 组合装配：把各域数据能力与事件出口注入 Harness。
 *   - 只在组合根出现，业务模块与 Harness 互不直接依赖；
 *   - 负责会话快照、Agent / 项目 / 供应商 / SKILL / MCP 数据的 DTO 转换。
 *
 * @author xuxueli 2026-11-29
 */

import type { BrowserWindow } from 'electron'
import type { IpcContext } from '@modules/common/main/ipc'
import { getSettings } from '@modules/settings/settings/main'
import { getProvider } from '@modules/settings/provider/main'
import { getProject, getProjectMemory, saveProjectMemory } from '@modules/settings/project/main'
import { getAgentById, getAgentMemory } from '@modules/plugin/agent/main'
import { listMcpRuntimeConfigs } from '@modules/plugin/mcp/main'
import { listSkillsForRuntime } from '@modules/plugin/skill/main'
import { buildMcpRuntimePath, buildRuntimePath } from '@modules/platform/main'
import { getSkillsDir } from '@modules/common/main/config/paths'
import {
  appendTurnMessages,
  countTurnsAfter,
  getSession,
  getSessionSummary,
  isSessionRemoved,
  listMessages,
  listMessagesAfter,
  listNewProjectMessages,
  replaceTurnMessages,
  saveSessionContextBreakdown,
  saveSessionSummary,
  startTurn,
  updateSession,
  updateSessionStatus
} from '@modules/chat/main'
import { CHAT_IPC, resolveSessionHumanMode } from '@modules/chat/shared'
import {
  configureHarness,
  resolveUnattendedInteraction,
  setInteractionAutoResolver,
  setSessionActiveResolver
} from '@modules/harness'
import type {
  HarnessAgentSnapshot,
  HarnessDataSource,
  HarnessProviderConfig,
  HarnessSessionSnapshot
} from '@modules/harness/shared'

/* 装配 Harness 依赖与运行期解析器（registerIpc 内调用一次） */
export function configureHarnessRuntime(
  ipc: IpcContext,
  getWindow: () => BrowserWindow | null
): void {
  /* 会话删除后，运行时迟到的流式事件 / 交互 / 轨迹统一丢弃 */
  setSessionActiveResolver((sessionId) => !isSessionRemoved(sessionId))
  /* 定时任务会话无人值守：交互请求直接结算，避免工具调用永久挂起 */
  setInteractionAutoResolver((sessionId, request) => {
    const session = getSession(sessionId)
    return session
      ? resolveUnattendedInteraction(resolveSessionHumanMode(session), request)
      : null
  })

  const data: HarnessDataSource = {
    getSession: toSessionSnapshot,
    getSessionSummary,
    getAgent: toAgentSnapshot,
    getProject: (projectId) => {
      const project = getProject(projectId)
      return project
        ? { id: project.id, path: project.path, memoryEnabled: project.memoryEnabled }
        : null
    },
    getProvider: toProviderConfig,
    getAgentMemory,
    getProjectMemoryState: (projectId) => {
      const memory = getProjectMemory(projectId)
      return {
        content: memory.content,
        lastMessageTime: memory.lastMessageTime,
        updateTime: memory.updateTime
      }
    },
    listSkills: listSkillsForRuntime,
    listMcpServers: listMcpRuntimeConfigs,
    getSettings,
    getRuntimePath: buildRuntimePath,
    getMcpRuntimePath: buildMcpRuntimePath,
    getSkillsDir
  }

  configureHarness({
    data,
    store: {
      beginTurn: startTurn,
      replaceTurnMessages,
      appendTurnMessages,
      updateSessionStatus,
      updateSessionTitle: (sessionId, title) => {
        updateSession(sessionId, { title })
      },
      saveContextBreakdown: saveSessionContextBreakdown,
      getSessionSummary,
      listMessages,
      listMessagesAfter,
      countTurnsAfter,
      saveSessionSummary,
      listNewProjectMessages,
      saveAgentMemory: (projectId, content, lastMessageTime) => {
        saveProjectMemory(projectId, content, lastMessageTime)
      },
      /* 进程内删除标记：事件高频路径只做内存判断，不查库 */
      isSessionActive: (sessionId) => !isSessionRemoved(sessionId)
    },
    events: {
      event: (payload) => ipc.send(CHAT_IPC.event, payload),
      interactionRequest: (prompt) => {
        if (!getWindow()) {
          return false
        }
        ipc.send(CHAT_IPC.interactionRequest, prompt)
        return true
      },
      interactionCancel: (requestId) => ipc.send(CHAT_IPC.interactionCancel, { requestId })
    }
  })
}

/* 会话 DTO → Harness 会话快照 */
function toSessionSnapshot(sessionId: number): HarnessSessionSnapshot | null {
  const session = getSession(sessionId)
  if (!session) {
    return null
  }
  return {
    id: session.id,
    title: session.title,
    projectId: session.projectId,
    agentId: session.agentId,
    providerId: session.providerId,
    modelId: session.modelId,
    reasoningLevel: session.reasoningLevel,
    permissionMode: session.permissionMode,
    humanMode: session.humanMode,
    effectiveHumanMode: resolveSessionHumanMode(session),
    triggerType: session.triggerType
  }
}

/* Agent DTO → Harness Agent 快照 */
function toAgentSnapshot(agentId: number): HarnessAgentSnapshot | null {
  const agent = getAgentById(agentId)
  if (!agent) {
    return null
  }
  return {
    id: agent.id,
    name: agent.name,
    systemPrompt: agent.systemPrompt,
    skillIds: agent.skillIds,
    mcpIds: agent.mcpIds,
    tools: agent.tools
  }
}

/* 供应商 DTO → Harness 供应商配置（解密后的 Key 由 provider 域给出） */
function toProviderConfig(providerId: number): HarnessProviderConfig | null {
  const provider = getProvider(providerId)
  if (!provider) {
    return null
  }
  return {
    id: provider.id,
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey ?? '',
    headers: provider.headers,
    enabled: provider.enabled,
    models: provider.models
  }
}
