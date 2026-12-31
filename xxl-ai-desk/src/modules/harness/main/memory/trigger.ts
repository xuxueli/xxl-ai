/*
 * 长期记忆生成触发：一轮对话结束后按保鲜间隔异步生成 / 更新长期记忆。
 *   - 记忆存储经数据端口读写，Harness 不持有 SQL；
 *   - 生成失败只记录日志并保留旧记忆，不阻断对话主流程。
 *
 * @author xuxueli 2026-11-29
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { translate } from '@modules/common/shared/i18n'
import { MEMORY_MAX_CHARS, MEMORY_REFRESH_MS } from '@modules/plugin/memory/shared'
import { clipMarkdown } from '@modules/common/shared'
import { isRuntimeSource } from '../../shared/session'
import { harnessDeps } from '../wiring'
import { resolveFallbackTarget } from '../model/target'
import { GENERATE_REQUEST_TIMEOUT, requestWorker } from '../runtime/host'
import type {
  HarnessProviderConfig,
  HarnessSessionSnapshot,
  ProjectMessages
} from '../../shared/ports'

/* 生成中的项目：同一项目同时只跑一个记忆任务，避免多会话并发覆盖 */
const generatingProjects = new Set<number>()

/* 生成入参最大转录长度（字符）：超长时主动丢弃最旧内容，只保留最近对话以控制成本 */
const TRANSCRIPT_MAX_CHARS = 60_000

/* 提取消息正文：只取 text 块，排除 thinking、工具结果与失败 / 中止提示 */
function extractMessageText(row: { content: string; data: string }): string {
  if (!row.data) {
    return row.content.trim()
  }
  try {
    const message = JSON.parse(row.data) as {
      content?: unknown
      stopReason?: string
      errorMessage?: string
    }
    /* 模型调用失败 / 用户中止产生的助手提示不属于真实对话 */
    if (message.stopReason === 'error' || message.stopReason === 'aborted' || message.errorMessage) {
      return ''
    }
    if (!Array.isArray(message.content)) {
      return row.content.trim()
    }
    return message.content
      .map((part) => {
        const block = part as { type?: string; text?: string }
        return block.type === 'text' ? (block.text ?? '') : ''
      })
      .join('')
      .trim()
  } catch {
    /* 解析失败退回归一化正文，保证记忆生成不中断 */
    return row.content.trim()
  }
}

/*
 * 分会话拼接转录：仅真实用户 / 助手正文，注入消息与工具结果不参与；
 * 同时返回有效消息数，用于生成日志。
 */
function buildTranscript(
  messages: ProjectMessages,
  language: string
): { text: string; count: number } {
  let count = 0
  const blocks = messages.sessions.map((session) => {
    const rows = session.messages
      .filter(
        (row) => (row.role === 'user' || row.role === 'assistant') && !isRuntimeSource(row.source)
      )
      .map((row) => ({ role: row.role, text: extractMessageText(row) }))
      .filter((row) => row.text)
    count += rows.length
    const body = rows.map((row) => `${row.role}: ${row.text}`).join('\n\n')
    if (!body) {
      return ''
    }
    const title = session.title || translate(language, 'harness.memorySessionUntitled')
    return `${translate(language, 'harness.memorySessionHeader', [title])}\n\n${body}`
  })
  const transcript = blocks.filter(Boolean).join('\n\n')
  return {
    text:
      transcript.length > TRANSCRIPT_MAX_CHARS
        ? transcript.slice(-TRANSCRIPT_MAX_CHARS)
        : transcript,
    count
  }
}

/* 生成一次记忆并等待结果 */
function generateMemory(input: {
  provider: HarnessProviderConfig
  modelId: string
  language: 'zh' | 'en'
  oldMemory: string
  transcript: string
  sessionId: number
}): Promise<string> {
  return requestWorker<string>(
    (requestId) => ({
      type: 'memory-generate',
      input: {
        requestId,
        sessionId: input.sessionId,
        provider: input.provider,
        modelId: input.modelId,
        language: input.language,
        oldMemory: input.oldMemory,
        transcript: input.transcript
      }
    }),
    GENERATE_REQUEST_TIMEOUT,
    t('runtime.error.memoryGenerateTimeout')
  )
}

/*
 * 一轮对话结束后调用：开启长期记忆时异步生成 / 保鲜。
 *   - 开关为全局设置，开启后全部项目生效；
 *   - 触发条件：记忆为空，或距上次生成超过 5 分钟，且存在新消息；
 *   - 转录按项目内全部会话；
 *   - 生成成功覆盖长期记忆，使新记忆下一轮生效。
 */
export async function maybeGenerateMemory(
  session: HarnessSessionSnapshot
): Promise<void> {
  /* 记忆归属项目：未归属项目的会话不生成 */
  if (!session.projectId) {
    return
  }
  const { data, store } = harnessDeps()
  const settings = data.getSettings()
  /* 长期记忆开关：关闭时不生成 */
  if (!settings.memoryEnabled) {
    return
  }
  const project = data.getProject(session.projectId)
  if (!project || generatingProjects.has(project.id)) {
    return
  }
  const memory = data.getMemoryState(project.id)
  const lastGeneratedAt = memory.updateTime ? Date.parse(memory.updateTime) : 0
  const needsRefresh =
    !memory.content.trim() ||
    !lastGeneratedAt ||
    Date.now() - lastGeneratedAt > MEMORY_REFRESH_MS
  if (!needsRefresh) {
    return
  }
  const pending = store.listNewProjectMessages(project.id, memory.lastMessageTime)
  if (pending.total === 0) {
    return
  }
  const transcript = buildTranscript(pending, settings.language)
  if (!transcript.text) {
    return
  }
  const providerId = session.providerId || settings.sessionDefaults.providerId
  const target = resolveFallbackTarget(
    session,
    settings,
    providerId ? data.getProvider(providerId) : null
  )
  if (!target) {
    log.warn(`[memory] 跳过生成：会话 ${session.id} 未找到可用模型`)
    return
  }
  const lastMessageTime = pending.lastMessageTime
  generatingProjects.add(project.id)
  try {
    const content = await generateMemory({
      provider: target.provider,
      modelId: target.modelId,
      language: settings.language,
      oldMemory: memory.content,
      transcript: transcript.text,
      sessionId: session.id
    })
    const saved = clipMarkdown(content, MEMORY_MAX_CHARS)
    if (!saved) {
      throw new Error(t('runtime.error.memoryEmpty'))
    }
    store.saveMemory(project.id, saved, lastMessageTime)
    log.info(`[memory] 项目 ${project.id} 记忆已更新（${transcript.count} 条消息）`)
  } catch (error) {
    /* 失败隔离：保留旧记忆，下一轮继续尝试 */
    log.warn(`[memory] 生成失败 project=${project.id} model=${target.modelId}`, error)
  } finally {
    generatingProjects.delete(project.id)
  }
}
