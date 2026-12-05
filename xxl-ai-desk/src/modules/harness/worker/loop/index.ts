/*
 * 会话 Loop：在运行时进程内执行一轮对话，处理重试、停止、终止与流式事件。
 *   - Agent 缓存由 session/runtime 管理；
 *   - 模型构建、工具装配、MCP 装配、token 估算分别由对应组件完成；
 *   - 本文件只保留控制流。
 *
 * @author xuxueli 2026-11-29
 */

import type { Agent } from '@earendil-works/pi-agent-core'
import { acquireAgent, isSessionAborted, markActiveAgent, unmarkActiveAgent } from '../session/runtime'
import { contextBreakdownOf } from '../content/token'
import { resolveModel } from '../model/invoke'
import { assembleBuiltinTools } from '../tool/assemble'
import { assembleMcpTools } from '../mcp/runtime'
import type { HostEvent, ProviderModelConfig } from '../../shared/protocol'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import type { ContextBreakdown, ReasoningLevel } from '@modules/common/shared/model'
import { translate, type AppLanguage } from '@modules/common/shared/i18n'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'
import type { AgentToolSwitches } from '@modules/plugin/agent/shared'
import type { RuntimeMessage } from './message'
import {
  appendAbortNote,
  appendAssistantNote,
  contextTokensOf,
  hasUserText,
  lastAssistant,
  markRuntimePrompt,
  toolResultText
} from './message'
import {
  isNonRetryable,
  MAX_REQUEST_RETRIES,
  RETRY_DELAY_MS,
  sleep
} from './retry'
import {
  createTraceHooks,
  createTraceTarget,
  handleTraceFailure,
  handleTraceMessageEnd,
  handleTraceToolEnd,
  handleTraceToolStart
} from '../model/trace'

/* 创建/获取会话 Agent 所需的运行时配置 */
export interface AgentRuntimeOptions {
  sessionId: number
  provider: ProviderModelConfig
  modelId: string
  /* 推理等级：仅对话模型生效 */
  reasoningLevel: ReasoningLevel
  systemPrompt: string
  /* 资源权限（决定工具装配与全局读写范围）与项目根目录（工作区边界） */
  resourcePermission: ResourcePermission
  rootDir: string
  /* 运行时装配指纹：与缓存不一致时重建会话 Agent */
  runtimeFingerprint: string
  /* 应用语言：工具错误与摘要文案使用对应语言 */
  language: AppLanguage
  /* 运行时 PATH（MCP stdio 与 run_command 共用） */
  runtimePath: string
  /* 已生效的 MCP 服务配置 */
  mcpServers: McpRuntimeConfig[]
  /* 已启用的技能索引 */
  skills: SkillRuntimeConfig[]
  /* 技能根目录（文件沙箱的技能库只读放行边界） */
  skillsDir: string
  /* 内置工具分类开关 */
  tools: AgentToolSwitches
  /* 会话是否已被终止（Agent 创建阶段用于提前跳出） */
  isAborted?: () => boolean
}

/* 单次请求超时（毫秒） */
const REQUEST_TIMEOUT_MS = 30_000

/* 按配置动态加载 Pi Agent，装配模型、内置工具与 MCP 工具 */
async function createAgent(options: AgentRuntimeOptions): Promise<Agent> {
  const { Agent: AgentClass } = await import('@earendil-works/pi-agent-core')
  const { models, model } = await resolveModel(options.provider, options.modelId, options.language)
  const builtin = await assembleBuiltinTools({
    resourcePermission: options.resourcePermission,
    rootDir: options.rootDir,
    sessionId: options.sessionId,
    language: options.language,
    skills: options.skills,
    skillsDir: options.skillsDir,
    tools: options.tools
  })
  const mcp = await assembleMcpTools({
    servers: options.mcpServers,
    resourcePermission: options.resourcePermission,
    language: options.language,
    runtimePath: options.runtimePath,
    isAborted: options.isAborted
  })
  /*
   * 模型通讯采集钩子常驻：是否真正记录由「本轮是否 begin」决定，
   * 这样开发者模式在会话中途开启也能立即生效，无需清理运行时缓存。
   */
  const agent = new AgentClass({
    initialState: {
      systemPrompt: `${options.systemPrompt}${builtin.guide}`,
      model,
      /* Default 交由供应商决定；Max 由 Pi 按模型能力自动降级 */
      thinkingLevel: options.reasoningLevel === 'default' ? 'off' : options.reasoningLevel,
      tools: [...builtin.tools, ...mcp.tools]
    },
    streamFn: (model, context, options) =>
      models.streamSimple(model, context, { ...options, timeoutMs: REQUEST_TIMEOUT_MS }),
    ...createTraceHooks(createTraceTarget(options.sessionId), options.provider.id, options.modelId)
  })
  /*
   * 后台装配完成：直接替换运行中 Agent 的工具集（Pi 官方支持，下一次请求生效并自动告知模型），
   * 无需重建 Agent，会话上下文不丢。
   */
  if (mcp.late) {
    void mcp.late
      .then((lateTools) => {
        agent.state.tools = [...builtin.tools, ...lateTools]
      })
      .catch(() => undefined)
  }
  return agent
}

/*
 * 应用本轮历史：系统指令在创建 Agent 时固化（指令 / 记忆 / 技能索引 / 模式说明），
 * 配置变化由运行时装配指纹触发重建；这里仅替换历史，避免把 system 消息冲掉。
 * 协议侧消息为不透明结构，边界处统一断言为运行时消息。
 */
export function applyRunMessages(agent: Agent, messages: unknown[]): void {
  const state = agent.state.messages as RuntimeMessage[]
  /* 按角色保留系统消息，不依赖「固定在下标 0」的隐式约定 */
  const systemMessages = state.filter((message) => message.role === 'system')
  agent.state.messages = [...systemMessages, ...(messages as RuntimeMessage[])] as never
}

/* 获取（或创建）会话 Agent：配置指纹变化时自动重建，旧上下文由历史消息恢复 */
export function getAgent(options: AgentRuntimeOptions): Promise<Agent> {
  return acquireAgent(options.sessionId, options.runtimeFingerprint, () => createAgent(options))
}

/* 执行一轮对话：请求失败重试、长度截断/未知状态统一按 error 处理 */
export async function runPrompt(
  agent: Agent,
  text: string,
  sink: (event: HostEvent) => void,
  sessionId = 0,
  language: AppLanguage = 'zh'
): Promise<RuntimeMessage[]> {
  const tr = (key: string, params?: Array<string | number>): string =>
    translate(language, key, params)
  /* 登记当前运行：终止请求不再依赖运行时缓存，多步执行中也能立即命中 */
  markActiveAgent(sessionId, agent)
  /* 采集目标：会话 + 对话来源（记忆生成使用独立目标，互不覆盖） */
  const traceTarget = createTraceTarget(sessionId)
  /* 本轮新增消息起点：每条消息结束即回传完整快照，供主进程增量落库 */
  const start = (agent.state.messages as RuntimeMessage[]).length
  const takeNew = (): RuntimeMessage[] =>
    (agent.state.messages as RuntimeMessage[]).slice(start)
  const unsubscribe = agent.subscribe((event) => {
    switch (event.type) {
      case 'message_update': {
        const inner = event.assistantMessageEvent
        if (inner.type === 'text_delta') {
          sink({ type: 'delta', text: inner.delta })
        } else if (inner.type === 'thinking_delta') {
          sink({ type: 'thinking', text: inner.delta })
        }
        break
      }
      case 'tool_execution_start': {
        handleTraceToolStart(traceTarget, event.toolCallId, event.toolName, event.args)
        /* 工具展示名：MCP 等工具由 AgentTool.label 携带真实的可读名称 */
        const toolLabel = agent.state.tools.find((tool) => tool.name === event.toolName)?.label
        sink({
          type: 'tool_start',
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          toolLabel,
          args: event.args
        })
        break
      }
      case 'tool_execution_end':
        handleTraceToolEnd(traceTarget, event.toolCallId, {
          isError: event.isError,
          text: toolResultText(event.result),
          durationMs: event.durationMs
        })
        sink({
          type: 'tool_end',
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          isError: event.isError,
          result: toolResultText(event.result),
          details: (event.result as { details?: unknown } | undefined)?.details,
          durationMs: event.durationMs
        })
        break
      case 'message_end': {
        handleTraceMessageEnd(traceTarget, event.message)
        /* 每次模型响应结束回传上下文用量，供顶栏实时展示占用占比 */
        const used = contextTokensOf(event.message)
        if (used > 0) {
          const breakdown: ContextBreakdown = contextBreakdownOf(agent, used)
          sink({
            type: 'usage',
            used,
            window: agent.state.model.contextWindow,
            ...breakdown
          })
        }
        /* 消息已完整结束：回传本轮快照，主进程立即落库（进程异常时已产生内容不丢） */
        sink({ type: 'checkpoint', messages: takeNew() })
        break
      }
      default:
        break
    }
  })

  let failures = 0
  let first = true
  try {
    while (true) {
      if (sessionId && isSessionAborted(sessionId)) {
        appendAbortNote(agent, start, tr('runtime.abortNote'))
        sink({ type: 'notice', message: tr('runtime.abortNote') })
        sink({ type: 'done' })
        return takeNew()
      }

      let thrown: unknown = null
      const continuePrompt = !first
      const promptText = first ? text : tr('runtime.continuePrompt')
      const beforeCount = (agent.state.messages as RuntimeMessage[]).length
      first = false
      /* 本次尝试开始时间：请求未发出即失败时用于计算耗时 */
      const attemptStartedAt = Date.now()
      try {
        await agent.prompt(promptText)
      } catch (error) {
        thrown = error
      } finally {
        /* 续写提示由运行时注入：标记后落库时不进入界面、不切分轮次 */
        if (continuePrompt) {
          markRuntimePrompt(agent, beforeCount, 'runtime:continue')
        }
      }

      /*
       * 用户终止：直接结束。
       * 仅当会话终止标记存在时才按终止处理；供应商 / 网络错误即使文案含 aborted，
       * 也应进入重试流程，避免多步执行被偶发误判为「用户主动终止」。
       */
      if (thrown && sessionId && isSessionAborted(sessionId)) {
        appendAbortNote(agent, start, tr('runtime.abortNote'))
        sink({ type: 'notice', message: tr('runtime.abortNote') })
        sink({ type: 'done' })
        return takeNew()
      }

      /* 请求未发出即异常（如缺 API Key / 模型不存在）：补记录，避免模型通讯缺失 */
      if (thrown) {
        handleTraceFailure(
          traceTarget,
          (thrown as Error)?.message || String(thrown),
          attemptStartedAt
        )
      }

      const last = lastAssistant(agent)
      const reason = thrown ? 'exception' : last?.stopReason

      /* 模型明确结束 */
      if (reason === 'stop') {
        sink({ type: 'done' })
        return takeNew()
      }

      /* 用户终止：写入终止备注后结束 */
      if (reason === 'aborted') {
        appendAbortNote(agent, start, tr('runtime.abortNote'))
        sink({ type: 'notice', message: tr('runtime.abortNote') })
        sink({ type: 'done' })
        return takeNew()
      }

      /*
       * 连续异常计数：模型请求正常返回（如 length 截断续写）时打断此前的累计链，
       * 从本次重新计数；只有连续异常才累计到阈值。
       */
      if (!thrown && reason !== 'error') {
        failures = 0
      }

      /* 所有异常统一按 error 处理：正文备注原因 + 连续重试 5 次 */
      const detail = thrown
        ? (thrown as Error)?.message || String(thrown)
        : reason === 'length'
          ? tr('runtime.truncated')
          : reason === 'error'
            ? last?.errorMessage || tr('runtime.modelError')
            : tr('runtime.unknownState', [reason || 'unknown'])

      /* 当前助手消息标记为 error，并写入可读原因 */
      if (!thrown && last) {
        last.stopReason = 'error'
        last.errorMessage = detail
      }

      /* 不可重试错误（401/402/403/404）：直接结束 */
      if (!thrown && isNonRetryable(detail)) {
        const note = `\n\n${tr('runtime.nonRetryable', [detail])}`
        appendAssistantNote(agent, note, !thrown, 'error')
        sink({ type: 'error', message: note })
        return takeNew()
      }

      failures += 1
      const appendToLast = !thrown
      const final = failures > MAX_REQUEST_RETRIES
      const note = final
        ? `\n\n${tr('runtime.final', [MAX_REQUEST_RETRIES + 1, detail])}`
        : `\n\n${tr('runtime.retry', [failures, detail])}`
      appendAssistantNote(agent, note, appendToLast, 'error')

      if (final) {
        sink({ type: 'error', message: note })
        return takeNew()
      }

      /* 非致命异常：界面标记错误备注，本轮继续 */
      sink({ type: 'notice', message: note })
      if (thrown && !hasUserText(agent, text)) {
        first = true
      }
      await sleep(RETRY_DELAY_MS)
    }
  } finally {
    unsubscribe()
    unmarkActiveAgent(sessionId)
  }
  return takeNew()
}
