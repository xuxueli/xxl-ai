/*
 * 会话压缩：一轮对话结束后检查上下文用量 / 轮次，满足条件时异步生成定长摘要。
 *   - 摘要与消费解耦：对话只读取摘要，压缩在后台完成，失败保留旧摘要；
 *   - 摘要内容包括旧摘要与此前增量，下次装配时传递「摘要 + 上次摘要后的全部增量」。
 *
 * @author xuxueli 2026-11-29
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { SESSION_SUMMARY_MAX_CHARS, isRuntimeSource } from '../../shared/session'
import { harnessDeps } from '../wiring'
import { resolveFallbackTarget } from '../model/target'
import { GENERATE_REQUEST_TIMEOUT, requestWorker } from '../runtime/host'
import type { HarnessStoredMessage } from '../../shared/ports'
import type { SessionSummaryGenerateInput } from '../../shared/protocol'

/* 上下文使用率触发阈值：达到 80% 即主动压缩 */
const SUMMARY_CONTEXT_RATIO = 0.8

/* 轮次触发阈值：距上次摘要后真实用户轮次达到 20 即主动压缩 */
const SUMMARY_TURN_LIMIT = 20

/* 压缩入参最大转录长度（字符）：超长从最旧内容截断，控制压缩请求成本 */
const TRANSCRIPT_MAX_CHARS = 60_000

/* 单个工具参数 / 结果的转录上限：保留动作与关键信息，不展开大段输出 */
const TOOL_TEXT_MAX_CHARS = 400

/* 生成中的会话：同一会话同时只跑一个摘要任务 */
const compressingSessions = new Set<number>()

/* 本轮上下文用量（每次模型响应结束后由 worker 回传） */
export interface SessionCompressionContext {
  sessionId: number
  usage: { used: number; window: number } | null
}

/* 提取消息正文：只取 text 块，排除 thinking 与工具调用 / 工具结果 */
function extractMessageText(row: HarnessStoredMessage): string {
  if (!row.data) {
    return row.content.trim()
  }
  try {
    const content = (JSON.parse(row.data) as { content?: unknown }).content
    if (!Array.isArray(content)) {
      return row.content.trim()
    }
    return content
      .map((part) => {
        const block = part as { type?: string; text?: string }
        return block.type === 'text' ? (block.text ?? '') : ''
      })
      .join('')
      .trim()
  } catch {
    return row.content.trim()
  }
}

/* 提取工具调用：工具名 + 参数，供摘要记录实际动作 */
function extractToolCalls(row: HarnessStoredMessage): string[] {
  if (!row.data) {
    return []
  }
  try {
    const content = (JSON.parse(row.data) as { content?: unknown }).content
    if (!Array.isArray(content)) {
      return []
    }
    return content
      .filter((part) => (part as { type?: string }).type === 'toolCall')
      .map((part) => {
        const block = part as { name?: string; arguments?: unknown }
        let args = ''
        try {
          args = JSON.stringify(block.arguments ?? {})
        } catch {
          args = String(block.arguments ?? '')
        }
        const clipped = args.length > TOOL_TEXT_MAX_CHARS ? `${args.slice(0, TOOL_TEXT_MAX_CHARS)}…` : args
        return `${block.name ?? 'tool'} ${clipped}`
      })
  } catch {
    return []
  }
}

/* 拼接增量转录：用户 / 助手正文 + 工具调用与结果，注入消息不参与 */
function buildTranscript(messages: HarnessStoredMessage[]): string {
  const lines: string[] = []
  for (const row of messages) {
    if (isRuntimeSource(row.source)) {
      continue
    }
    if (row.role === 'user' || row.role === 'assistant') {
      const text = extractMessageText(row)
      if (text) {
        lines.push(`${row.role}: ${text}`)
      }
      if (row.role === 'assistant') {
        const calls = extractToolCalls(row)
        if (calls.length > 0) {
          lines.push(`tool_call: ${calls.join(' | ')}`)
        }
      }
      continue
    }
    if (row.role === 'toolResult') {
      const text = extractMessageText(row) || row.content.trim()
      if (text) {
        const clipped = text.length > TOOL_TEXT_MAX_CHARS ? `${text.slice(0, TOOL_TEXT_MAX_CHARS)}…` : text
        lines.push(`tool_result: ${clipped}`)
      }
    }
  }
  const text = lines.join('\n\n')
  return text.length > TRANSCRIPT_MAX_CHARS ? text.slice(-TRANSCRIPT_MAX_CHARS) : text
}

/* 是否满足压缩条件：无摘要、上下文使用率 ≥ 80%、摘要后轮次 ≥ 20 */
function shouldCompress(
  summary: string,
  turns: number,
  usage: SessionCompressionContext['usage']
): boolean {
  if (!summary.trim()) {
    return true
  }
  if (turns >= SUMMARY_TURN_LIMIT) {
    return true
  }
  if (!usage || usage.window <= 0) {
    return false
  }
  return usage.used / usage.window >= SUMMARY_CONTEXT_RATIO
}

/* 生成一次会话摘要并等待结果 */
function generateSummary(
  input: Omit<SessionSummaryGenerateInput, 'requestId'>
): Promise<string> {
  return requestWorker<string>(
    (requestId) => ({
      type: 'summary-generate',
      input: { ...input, requestId }
    }),
    GENERATE_REQUEST_TIMEOUT,
    t('runtime.error.summaryGenerateTimeout')
  )
}

/*
 * 一轮对话结束后调用：满足条件时异步压缩摘要。
 *   - 先按游标加载增量，生成成功后把游标推进到本次覆盖的最后一条消息；
 *   - 生成期间会话被删除则丢弃结果；失败保留旧摘要，下一轮继续尝试。
 */
export async function maybeCompressSession(context: SessionCompressionContext): Promise<void> {
  const { sessionId } = context
  if (!sessionId || compressingSessions.has(sessionId)) {
    return
  }
  const { data, store } = harnessDeps()
  const current = store.getSessionSummary(sessionId)
  const messages = store.listHistoryMessagesAfter(sessionId, current.lastMessageId)
  if (messages.length === 0) {
    return
  }
  const turns = store.countTurnsAfter(sessionId, current.lastMessageId)
  if (!shouldCompress(current.summary, turns, context.usage)) {
    return
  }
  const transcript = buildTranscript(messages)
  if (!transcript) {
    return
  }
  const session = data.getSession(sessionId)
  if (!session) {
    return
  }
  const settings = data.getSettings()
  const providerId = session.providerId || settings.sessionDefaults.providerId
  const target = resolveFallbackTarget(
    session,
    settings,
    providerId ? data.getProvider(providerId) : null
  )
  if (!target) {
    log.warn(`[session-summary] 跳过压缩：会话 ${sessionId} 未找到可用模型`)
    return
  }
  const lastMessageId = messages[messages.length - 1].messageId
  compressingSessions.add(sessionId)
  try {
    const content = await generateSummary({
      provider: { ...target.provider, sessionId },
      modelId: target.modelId,
      language: settings.language,
      oldSummary: current.summary,
      transcript,
      sessionId
    })
    const saved = content.trim().slice(0, SESSION_SUMMARY_MAX_CHARS)
    if (!saved) {
      throw new Error(t('runtime.error.summaryGenerateFailed'))
    }
    /* 生成期间会话被删除：丢弃结果，避免孤儿摘要 */
    if (!store.isSessionActive(sessionId)) {
      return
    }
    store.saveSessionSummary(sessionId, saved, lastMessageId)
    log.info(`[session-summary] 会话 ${sessionId} 摘要已更新（${turns} 轮增量）`)
  } catch (error) {
    /* 失败隔离：保留旧摘要与游标，下一轮继续尝试 */
    log.warn(`[session-summary] 压缩失败 session=${sessionId}`, error)
  } finally {
    compressingSessions.delete(sessionId)
  }
}
