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
import type { HostEvent, ModelRequestTrace, ProviderModelConfig, ToolSource } from '../../shared/protocol'
import type { ResourcePermission } from '@modules/common/shared/resourcePermission'
import type { ModelImageContent, ReasoningLevel } from '@modules/common/shared/model'
import { translate, type AppLanguage } from '@modules/common/shared/i18n'
import type { McpRuntimeConfig } from '@modules/plugin/mcp/shared'
import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'
import type { AgentToolSwitches } from '@modules/plugin/agent/shared'
import type { RuntimeMessage } from './message'
import {
  appendAbortNote,
  appendAssistantNote,
  assistantTextOf,
  contextTokensOf,
  hasUserText,
  lastAssistantSince,
  markRuntimePrompt,
  toolResultText
} from './message'
import { MAX_CONSECUTIVE_FAILURES, RETRY_DELAY_MS, sleep } from './retry'


/* 创建/获取会话 Agent 所需的运行时配置 */
export interface AgentRuntimeOptions {
  sessionId: number
  provider: ProviderModelConfig
  modelId: string
  /* 推理等级：仅选中推理标签的模型生效 */
  reasoningLevel: ReasoningLevel
  systemPrompt: string
  /* 动态提示词（记忆 / 摘要）：拼在内置工具清单之后，保护静态前缀缓存 */
  dynamicPrompt: string
  /* 资源权限（决定工具装配与全局读写范围）与项目根目录（工作区边界） */
  resourcePermission: ResourcePermission
  rootDir: string
  /* 运行时装配指纹：与缓存不一致时重建会话 Agent */
  runtimeFingerprint: string
  /* 应用语言：工具错误与摘要文案使用对应语言 */
  language: AppLanguage
  /* 运行时 PATH（MCP stdio 与 bash 共用） */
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

/* 单次请求超时（毫秒）：统一 2 分钟 */
const REQUEST_TIMEOUT_MS = 120_000

/* Agent 的 MCP 工具名集合：工具来源按集合判定，避免依赖工具名前缀 */
const AGENT_MCP_TOOL_NAMES = new WeakMap<Agent, Set<string>>()

/* Agent 待消费的模型请求 trace：按请求顺序与 message_end 一一对应 */
const AGENT_REQUEST_TRACES = new WeakMap<Agent, ModelRequestTrace[]>()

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
  const requestTraces: ModelRequestTrace[] = []
  const systemPrompt = `${options.systemPrompt}${builtin.guide}${options.dynamicPrompt}`
  const agent = new AgentClass({
    initialState: {
      systemPrompt,
      model,
      /* Default 交由供应商决定；Max 由 Pi 按模型能力自动降级 */
      thinkingLevel: options.reasoningLevel === 'default' ? 'off' : options.reasoningLevel,
      tools: [...builtin.tools, ...mcp.tools]
    },
    streamFn: (model, context, streamOptions) => {
      /* 调用前记录请求上下文：随助手消息落库，供会话轨迹查看 */
      const trace: ModelRequestTrace = {
        providerId: options.provider.id,
        modelId: options.modelId,
        contextWindow: model.contextWindow,
        httpStatus: 0,
        request: JSON.stringify({
          messages: context.messages
        })
      }
      requestTraces.push(trace)
      const externalOnResponse = streamOptions?.onResponse
      const stream = models.streamSimple(model, context, {
        ...streamOptions,
        timeoutMs: REQUEST_TIMEOUT_MS,
        /* 采集真实响应状态码（含重试与错误响应），随本次请求 trace 落库 */
        onResponse: async (response, responseModel) => {
          trace.httpStatus = Number(response?.status) || 0
          await externalOnResponse?.(response, responseModel)
        }
      })
      /* 请求失败不会产生 message_end：移除对应 trace，避免被下一次成功响应误消费 */
      void stream.result().catch(() => {
        const index = requestTraces.indexOf(trace)
        if (index >= 0) {
          requestTraces.splice(index, 1)
        }
      })
      return stream
    }
  })
  AGENT_REQUEST_TRACES.set(agent, requestTraces)
  const mcpToolNames = new Set(mcp.tools.map((tool) => tool.name))
  AGENT_MCP_TOOL_NAMES.set(agent, mcpToolNames)
  /*
   * 后台装配完成：直接替换运行中 Agent 的工具集（Pi 官方支持，下一次请求生效并自动告知模型），
   * 无需重建 Agent，会话上下文不丢。
   */
  if (mcp.late) {
    void mcp.late
      .then((lateTools) => {
        agent.state.tools = [...builtin.tools, ...lateTools]
        lateTools.forEach((tool) => mcpToolNames.add(tool.name))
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

/* 执行一轮对话：请求失败重试；长度截断与已产生正文的传输中断均按截断收敛，不再续写 */
export interface RunPromptInput {
  /* 会话 Agent */
  agent: Agent
  /* 本轮文本（已附加附件路径块） */
  text: string
  /* 流式事件出口 */
  sink: (event: HostEvent) => void
  /* 会话主键（0 表示不登记运行态） */
  sessionId?: number
  /* 应用语言 */
  language?: AppLanguage
  /* 知识库检索上下文（拼到本轮提问前） */
  knowledgeContext?: string
  /* 本轮用户图片内容（仅多模态模型下发） */
  images?: ModelImageContent[]
}

export async function runPrompt(input: RunPromptInput): Promise<RuntimeMessage[]> {
  const {
    agent,
    text,
    sink,
    sessionId = 0,
    language = 'zh',
    knowledgeContext = '',
    images = []
  } = input
  const tr = (key: string, params?: Array<string | number>): string =>
    translate(language, key, params)
  /* 登记当前运行：终止请求不再依赖运行时缓存，多步执行中也能立即命中 */
  markActiveAgent(sessionId, agent)
  /* 本轮新增消息起点：每条消息结束即回传完整快照，供主进程增量落库 */
  const start = (agent.state.messages as RuntimeMessage[]).length
  /* 模型请求 trace：每个 message_end 消费一条，并注入到该条消息的落库副本 */
  const requestTraces = AGENT_REQUEST_TRACES.get(agent) ?? []
  /* 新一轮开始清理上一轮异常退出遗留的请求 trace */
  requestTraces.length = 0
  const messageTraces = new WeakMap<object, ModelRequestTrace>()
  const takeNew = (): RuntimeMessage[] =>
    (agent.state.messages as RuntimeMessage[]).slice(start).map((message) => {
      const trace = messageTraces.get(message as object)
      /* 只注入落库副本，不污染 Agent 上下文 */
      return trace ? ({ ...message, requestTrace: trace } as RuntimeMessage) : message
    })
  /* 截断收尾：保留当前正文按 truncated 收敛，不再续写产生新步骤 */
  const settleTruncated = (partial?: RuntimeMessage): RuntimeMessage[] => {
    if (partial) {
      partial.stopReason = 'length'
      delete partial.errorMessage
    }
    sink({ type: 'done' })
    return takeNew()
  }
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
        /* 工具展示名：MCP 等工具由 AgentTool.label 携带真实的可读名称 */
        const toolLabel = agent.state.tools.find((tool) => tool.name === event.toolName)?.label
        const toolSource: ToolSource = AGENT_MCP_TOOL_NAMES.get(agent)?.has(event.toolName)
          ? 'mcp'
          : 'builtin'
        sink({
          type: 'tool_start',
          toolCallId: event.toolCallId,
          toolName: event.toolName,
          toolSource,
          toolLabel,
          args: event.args
        })
        break
      }
      case 'tool_execution_end':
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
        /* 每次模型响应结束回传上下文用量，供顶栏实时展示占用占比 */
        const used = contextTokensOf(event.message)
        const breakdown = used > 0 ? contextBreakdownOf(agent, used) : null
        if (used > 0) {
          sink({
            type: 'usage',
            used,
            window: agent.state.model.contextWindow,
            ...breakdown!
          })
        }
        /* 把本次请求 trace 绑定到对应助手消息，落库时写入 llm_data */
        const trace = requestTraces.shift()
        if (trace) {
          if (breakdown) {
            trace.contextBreakdown = breakdown
          }
          messageTraces.set(event.message as object, trace)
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
  /* 首轮实际下发文本（含知识库上下文），重试判断是否已写入上下文时按此匹配 */
  const firstPromptText = knowledgeContext ? `${knowledgeContext}\n\n${text}` : text
  try {
    while (true) {
      if (sessionId && isSessionAborted(sessionId)) {
        appendAbortNote(agent, start, tr('runtime.abortNote'))
        sink({ type: 'notice', message: tr('runtime.abortNote'), status: 'aborted' })
        sink({ type: 'done' })
        return takeNew()
      }

      let thrown: unknown = null
      const continuePrompt = !first
      const promptText = first ? firstPromptText : tr('runtime.continuePrompt')
      const promptImages = first ? images : []
      const beforeCount = (agent.state.messages as RuntimeMessage[]).length
      first = false
      try {
        await agent.prompt(promptText, promptImages.length > 0 ? promptImages : undefined)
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
        sink({ type: 'notice', message: tr('runtime.abortNote'), status: 'aborted' })
        sink({ type: 'done' })
        return takeNew()
      }

      const last = lastAssistantSince(agent, start)
      const reason = thrown ? 'exception' : last?.stopReason

      /* 模型明确结束 */
      if (reason === 'stop') {
        sink({ type: 'done' })
        return takeNew()
      }

      /* 用户终止：写入终止备注后结束 */
      if (reason === 'aborted') {
        appendAbortNote(agent, start, tr('runtime.abortNote'))
        sink({ type: 'notice', message: tr('runtime.abortNote'), status: 'aborted' })
        sink({ type: 'done' })
        return takeNew()
      }

      /*
       * 长度截断：直接按截断结束本轮，不再续写。
       * 续写会开启新的模型步骤，导致前半段正文进入过程区、后半段留在正文区。
       */
      if (!thrown && reason === 'length') {
        return settleTruncated()
      }

      /*
       * 已产生正文后的传输 / 流异常：按截断收敛，保留当前正文，不再续写。
       * 只认本次请求新增的助手消息，避免误用上一步工具步骤的正文。
       */
      if (thrown) {
        const partial = lastAssistantSince(agent, beforeCount)
        if (assistantTextOf(partial).trim()) {
          return settleTruncated(partial)
        }
      }

      /* 所有异常统一按 error 处理：正文备注原因 + 连续重试 5 次 */
      const detail = thrown
        ? (thrown as Error)?.message || String(thrown)
        : reason === 'error'
          ? last?.errorMessage || tr('runtime.modelError')
          : tr('runtime.unknownState', [reason || 'unknown'])

      /* 当前助手消息标记为 error，并写入可读原因 */
      if (!thrown && last) {
        last.stopReason = 'error'
        last.errorMessage = detail
      }

      failures += 1
      const final = failures >= MAX_CONSECUTIVE_FAILURES
      const note = final
        ? `\n\n${tr('runtime.final', [MAX_CONSECUTIVE_FAILURES, detail])}`
        : `\n\n${tr('runtime.retry', [failures, detail])}`

      if (final) {
        /* 终态失败才写入助手正文并下发 error；仅本轮已有助手消息时才追加，避免篡改上轮历史 */
        appendAssistantNote(agent, note, Boolean(!thrown && last), 'error')
        sink({ type: 'error', message: note })
        return takeNew()
      }

      /* 非致命异常：只下发重试事件，由主进程落库为 retry 过程片段 */
      sink({ type: 'retry', message: note.trim() })
      if (thrown && !hasUserText(agent, firstPromptText, start)) {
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
