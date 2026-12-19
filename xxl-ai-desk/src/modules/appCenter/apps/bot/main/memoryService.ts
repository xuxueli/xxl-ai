/*
 * Bot 记忆压缩：按游标 / 时间 / 消息阈值异步压缩，不阻塞对话。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { getSettings } from '@modules/settings/settings/main'
import { isBotEnabled } from './appState'
import { getBot, saveMemory } from './botService'
import { countMessagesAfter, getMessage, listMessagesAfter } from './messageService'
import { resolveBotChatTarget } from './modelTarget'
import { runBotGenerate } from './runtime'
import { buildMemorySystemPrompt, buildMemoryUserPrompt } from './prompt'

/* 同一时间只跑一个压缩任务 */
let compacting = false

/* 消息转录：只保留用户 / Bot 正文；覆盖上次记忆生成至今的全部新消息 */
function transcriptOf(): { text: string; lastId: number } {
  const bot = getBot()
  const messages = listMessagesAfter(bot.memoryLastMessageId, 500)
  const text = messages
    .map((item) => `${item.role === 'user' ? '用户' : 'Bot'}：${item.content}`)
    .join('\n\n')
  return { text, lastId: messages.at(-1)?.id ?? bot.memoryLastMessageId }
}

/* 检查并压缩记忆 */
export async function maybeCompactMemory(): Promise<void> {
  if (compacting) {
    return
  }
  const bot = getBot()
  if (!isBotEnabled()) {
    return
  }
  const newCount = countMessagesAfter(bot.memoryLastMessageId)
  if (newCount <= 0) {
    return
  }
  const lastAt = bot.memoryLastMessageId
    ? getMessage(bot.memoryLastMessageId)?.addTime ?? bot.addTime
    : bot.addTime
  const elapsed = Date.now() - Date.parse(lastAt || bot.addTime)
  const intervalMs = bot.memoryConfig.minIntervalMinutes * 60_000
  if (newCount <= bot.memoryConfig.messageThreshold && elapsed <= intervalMs) {
    return
  }
  const target = resolveBotChatTarget(bot)
  if ('error' in target) {
    return
  }
  const { text, lastId } = transcriptOf()
  if (!text.trim() || !lastId) {
    return
  }
  compacting = true
  try {
    const content = await runBotGenerate({
      provider: target.provider,
      modelId: target.modelId,
      reasoningLevel: bot.reasoningLevel,
      systemPrompt: buildMemorySystemPrompt(),
      userContent: buildMemoryUserPrompt(bot.memory, text),
      language: getSettings().language,
      temperature: 0.2,
      maxTokens: 3000,
      timeoutMs: 120_000
    })
    if (content.trim()) {
      saveMemory(content.trim(), lastId)
    }
  } catch (error) {
    log.warn('[bot] 记忆压缩失败', error)
  } finally {
    compacting = false
  }
}
