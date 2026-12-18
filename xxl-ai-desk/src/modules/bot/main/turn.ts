/*
 * Bot 对话回合：组装上下文、流式落库、解析 bot-action。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { getSettings } from '@modules/settings/settings/main'
import { abortTurn, runTurn } from '@modules/harness'
import { getProject } from '@modules/plugin/project/main'
import {
  BOT_EVENT,
  BOT_HISTORY_LIMIT,
  BOT_SESSION_READ_MAX_ROUNDS,
  type BotDTO,
  type BotEvent,
  type BotEventType,
  type BotTaskCommand,
  type BotTaskPlanStep
} from '../shared/contracts'
import { getBot } from './botService'
import { botHooks } from './hooks'
import { maybeCompactMemory } from './memoryService'
import {
  appendNotice,
  appendOperation,
  getMessage,
  insertMessage,
  listMessages,
  updateMessage
} from './messageService'
import type { BotProviderConfig } from '../shared/provider'
import { resolveBotChatTarget } from './modelTarget'
import {
  createBoundSession,
  readBoundSessionTranscript,
  requireBoundSession
} from './projectSession'
import {
  buildChatSystemPrompt,
  buildSessionReadPrompt,
  buildTaskIntro,
  buildTaskRepairSystemPrompt,
  buildTaskRepairUserPrompt,
  toChatMessages
} from './prompt'
import { abortBotRequest, runBotChat, runBotGenerate } from './runtime'
import { createTask, initPlan, listTasks, taskCommand } from './taskService'
import { runBotTaskNow } from './supervisor'

/* 当前是否有一轮 Bot 对话 */
let running = false

/* 当前流式消息 id */
let runningMessageId = 0

/* Bot 动作标记：流式期间不展示，动作块只在回合结束后解析 */
const ACTION_MARKER = '```bot-action'

/* 流式可见尾部：截断动作标记及其后续内容，避免原始 JSON 闪现在对话里 */
function visibleEndOf(buffer: string): number {
  const at = buffer.indexOf(ACTION_MARKER)
  if (at >= 0) {
    return at
  }
  /* 结尾是标记前缀时先扣住，等下一个增量补齐后再判断 */
  const maxPrefix = Math.min(ACTION_MARKER.length - 1, buffer.length)
  for (let size = maxPrefix; size > 0; size -= 1) {
    if (buffer.endsWith(ACTION_MARKER.slice(0, size))) {
      return buffer.length - size
    }
  }
  return buffer.length
}

/* 提取 bot-action 块 */
function extractAction(content: string): {
  text: string
  action: Record<string, unknown> | null
} {
  const marker = '```bot-action'
  const start = content.lastIndexOf(marker)
  if (start < 0) {
    return { text: content, action: null }
  }
  const bodyStart = content.indexOf('\n', start)
  const end = content.indexOf('```', bodyStart + 1)
  if (bodyStart < 0 || end < 0) {
    return { text: content, action: null }
  }
  try {
    const action = JSON.parse(content.slice(bodyStart + 1, end).trim()) as Record<string, unknown>
    const text = `${content.slice(0, start)}${content.slice(end + 3)}`.trim()
    return { text, action }
  } catch {
    return { text: content, action: null }
  }
}

/* 解析模型输出中的 JSON 对象 */
function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) {
    return null
  }
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1)) as unknown
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/* 模型回复看起来在创建任务但缺少 action 块 */
function looksLikeTaskCreated(text: string): boolean {
  return (
    /(任务已创建|任务已提交|任务创建|已创建任务|任务说明)/.test(text) &&
    /(执行步骤|步骤)/.test(text)
  )
}

/* 兜底修复：模型只输出任务介绍却漏掉 bot-action 时，提取 create_task 参数 */
async function repairTaskAction(
  bot: BotDTO,
  target: { provider: BotProviderConfig; modelId: string },
  userText: string,
  replyText: string
): Promise<Record<string, unknown> | null> {
  try {
    const raw = await runBotGenerate({
      provider: target.provider,
      modelId: target.modelId,
      reasoningLevel: bot.reasoningLevel,
      systemPrompt: buildTaskRepairSystemPrompt(bot),
      userContent: buildTaskRepairUserPrompt(userText, replyText),
      language: getSettings().language,
      temperature: 0.1,
      maxTokens: 2000,
      timeoutMs: 60_000
    })
    const parsed = parseJsonObject(raw)
    if (!parsed) {
      return null
    }
    const title = String(parsed.title ?? '').trim()
    const goal = String(parsed.goal ?? '').trim()
    const steps = actionSteps(bot, parsed.steps)
    if (!title || !goal || steps.length === 0) {
      return null
    }
    return {
      action: 'create_task',
      title,
      goal,
      acceptance: String(parsed.acceptance ?? '').trim(),
      timeoutMinutes: Number(parsed.timeoutMinutes) || 0,
      steps
    }
  } catch (error) {
    log.warn('[bot] 任务创建动作修复失败', error)
    return null
  }
}

/* 校验动作步骤 */
function actionSteps(bot: BotDTO, raw: unknown): BotTaskPlanStep[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const projectIds = new Set(bot.projectBindings.map((item) => item.projectId))
  const steps: BotTaskPlanStep[] = []
  raw.forEach((item, index) => {
    const source = item as Record<string, unknown>
    const projectId = Number(source.projectId) || 0
    const title = String(source.title ?? '').trim()
    const goal = String(source.goal ?? '').trim()
    if (!projectIds.has(projectId) || !title || !goal) {
      return
    }
    steps.push({
      no: index + 1,
      projectId,
      title,
      goal,
      acceptance: String(source.acceptance ?? '').trim()
    })
  })
  return steps
}

/* 构造操作事件：只记录 Bot 自身动作，顺序由 seq 保证 */
function buildEvent(seq: number, eventType: BotEventType, eventValue: string): BotEvent {
  return { seq, eventType, eventValue, at: new Date().toISOString() }
}

/* 追加系统级提示并推送给渲染层 */
function notifyNotice(content: string): void {
  const message = appendNotice(content)
  botHooks().notifyChanged({ type: 'message', message })
}

/* 执行 create_task 动作 */
function applyCreateTask(
  action: Record<string, unknown>,
  bot: BotDTO,
  startSeq: number
): BotEvent[] {
  const steps = actionSteps(bot, action.steps)
  try {
    const task = createTask({
      title: String(action.title ?? '').trim(),
      goal: String(action.goal ?? '').trim(),
      acceptance: String(action.acceptance ?? '').trim(),
      timeoutMinutes: Number(action.timeoutMinutes) || 0
    })
    if (steps.length > 0) {
      initPlan(task.id, steps)
    }
    botHooks().notifyChanged({ type: 'task', taskId: task.id })
    runBotTaskNow(task.id)
    return [buildEvent(startSeq, BOT_EVENT.taskCreate, JSON.stringify({ taskId: task.id }))]
  } catch (error) {
    notifyNotice((error as Error).message)
    return []
  }
}

/* 执行 task_command 动作 */
function applyTaskCommand(action: Record<string, unknown>): BotEvent[] {
  const taskId = Number(action.taskId) || 0
  const command = String(action.command ?? '') as BotTaskCommand
  if (!taskId || !['cancel', 'retry'].includes(command)) {
    return []
  }
  try {
    const sessionId = taskCommand(taskId, command)
    if (command === 'cancel' && sessionId) {
      void abortTurn(sessionId)
    }
    botHooks().notifyChanged({ type: 'task', taskId })
    if (command === 'retry') {
      runBotTaskNow(taskId)
    }
    return []
  } catch (error) {
    notifyNotice((error as Error).message)
    return []
  }
}

/* 执行 session_create 动作 */
function applySessionCreate(
  action: Record<string, unknown>,
  bot: BotDTO
): BotEvent[] {
  const projectId = Number(action.projectId) || 0
  const title = String(action.title ?? '').trim()
  const text = String(action.text ?? '').trim()
  try {
    const session = createBoundSession(bot, projectId, title)
    const projectName = getProject(session.projectId)?.name ?? String(session.projectId)
    botHooks().notifySessionChanged(session.id)
    if (text) {
      void runTurn({ sessionId: session.id, text }).catch((error) => {
        log.error(`[bot] 项目会话执行失败 session=${session.id}`, error)
      })
    }
    const message = appendOperation(
      BOT_EVENT.sessionCreate,
      {
        sessionId: session.id,
        projectId: session.projectId,
        title: session.title,
        hasText: Boolean(text)
      },
      `${t('bot.operation.sessionCreate', [
        projectName,
        session.title || t('bot.prompt.untitledSession')
      ])}${text ? `\n${text}` : ''}`
    )
    botHooks().notifyChanged({ type: 'message', message })
    return []
  } catch (error) {
    notifyNotice((error as Error).message)
    return []
  }
}

/* 执行 session_send 动作 */
function applySessionSend(
  action: Record<string, unknown>,
  bot: BotDTO
): BotEvent[] {
  const sessionId = Number(action.sessionId) || 0
  const text = String(action.text ?? '').trim()
  if (!sessionId || !text) {
    return []
  }
  try {
    const { session, projectName } = requireBoundSession(bot, sessionId)
    void runTurn({ sessionId: session.id, text }).catch((error) => {
      log.error(`[bot] 项目会话执行失败 session=${session.id}`, error)
    })
    const message = appendOperation(
      BOT_EVENT.sessionSend,
      {
        sessionId: session.id,
        projectId: session.projectId,
        title: session.title
      },
      `${t('bot.operation.sessionSend', [
        projectName,
        session.title || t('bot.prompt.untitledSession')
      ])}\n${text}`
    )
    botHooks().notifyChanged({ type: 'message', message })
    return []
  } catch (error) {
    notifyNotice((error as Error).message)
    return []
  }
}

/* 执行 action，返回本次新建任务的事件；命令类动作直接更新任务卡 */
function applyAction(action: Record<string, unknown>, bot: BotDTO, startSeq: number): BotEvent[] {
  const type = String(action.action ?? '')
  if (type === 'create_task') {
    return applyCreateTask(action, bot, startSeq)
  }
  if (type === 'task_command') {
    return applyTaskCommand(action)
  }
  if (type === 'session_create') {
    return applySessionCreate(action, bot)
  }
  if (type === 'session_send') {
    return applySessionSend(action, bot)
  }
  return []
}

/* 发送一条用户消息并驱动一轮 Bot 回复 */
export async function sendBotMessage(text: string): Promise<void> {
  const content = text.trim()
  if (!content) {
    return
  }
  if (running) {
    notifyNotice(t('bot.error.replyBusy'))
    return
  }
  const bot = getBot()
  if (!bot.enabled) {
    const message = insertMessage('bot', 'error', '', t('bot.error.disabled'))
    botHooks().notifyChanged({ type: 'message', message })
    return
  }
  const target = resolveBotChatTarget(bot)
  if ('error' in target) {
    const message = insertMessage('bot', 'error', '', target.error)
    botHooks().notifyChanged({ type: 'message', message })
    return
  }
  running = true
  try {
    const userMessage = insertMessage('user', 'success', content)
    botHooks().notifyChanged({ type: 'message', message: userMessage })
    const history = listMessages(BOT_HISTORY_LIMIT)
    const placeholder = insertMessage('bot', 'running', '')
    runningMessageId = placeholder.id
    botHooks().notifyChanged({ type: 'message', message: placeholder })

    const tasks = listTasks()
    const systemPrompt = buildChatSystemPrompt(bot, tasks)
    let messages = toChatMessages(history)
    let sessionReads = 0
    let finalText = ''
    let finalAction: Record<string, unknown> | null = null
    let aborted = false
    for (;;) {
      let buffer = ''
      /* 已推送到渲染层的可见长度：动作标记之后的内容不再下发 */
      let sentLength = 0
      let lastPersist = 0
      const result = await runBotChat(
        {
          provider: target.provider,
          modelId: target.modelId,
          reasoningLevel: bot.reasoningLevel,
          systemPrompt,
          messages,
          language: getSettings().language,
          temperature: 0.7,
          maxTokens: 6000,
          timeoutMs: 180_000
        },
        (delta) => {
          buffer += delta
          const visibleEnd = visibleEndOf(buffer)
          if (visibleEnd > sentLength) {
            botHooks().notifyChanged({
              type: 'message-delta',
              id: placeholder.id,
              text: buffer.slice(sentLength, visibleEnd)
            })
            sentLength = visibleEnd
          }
          const now = Date.now()
          if (now - lastPersist > 3000) {
            lastPersist = now
            updateMessage(placeholder.id, { content: buffer.slice(0, visibleEnd) })
          }
        }
      )
      if (result.aborted) {
        aborted = true
        const content = result.content || buffer
        updateMessage(placeholder.id, {
          content: content.slice(0, visibleEndOf(content)),
          status: 'aborted'
        })
        break
      }
      const raw = result.content || buffer
      const parsed = extractAction(raw)
      const actionType = parsed.action ? String(parsed.action.action ?? '') : ''
      /* 查看会话正文：把结果回填给模型继续回答，中间过程不展示、不落库 */
      if (actionType === 'session_read') {
        if (sessionReads >= BOT_SESSION_READ_MAX_ROUNDS) {
          finalText = parsed.text || t('bot.error.sessionReadLimit')
          break
        }
        sessionReads += 1
        const sessionId = Number(parsed.action?.sessionId) || 0
        let transcript = ''
        try {
          transcript = buildSessionReadPrompt(sessionId, readBoundSessionTranscript(bot, sessionId))
        } catch (error) {
          transcript = t('bot.error.sessionReadFailed', [(error as Error).message])
        }
        messages = [
          ...messages,
          { role: 'assistant', content: raw },
          { role: 'user', content: transcript }
        ]
        updateMessage(placeholder.id, { content: '' })
        const cleared = getMessage(placeholder.id)
        if (cleared) {
          botHooks().notifyChanged({ type: 'message', message: cleared })
        }
        continue
      }
      finalText = parsed.text
      finalAction = parsed.action
      break
    }
    /* 模型只输出任务介绍漏掉 action 时自动修复补建任务 */
    if (!aborted && !finalAction && looksLikeTaskCreated(finalText)) {
      finalAction = await repairTaskAction(bot, target, content, finalText)
    }
    if (!aborted) {
      /* 对话事件常驻；动作事件随最终消息一次写库 */
      const events: BotEvent[] = [buildEvent(1, BOT_EVENT.chatReply, JSON.stringify({}))]
      if (finalAction) {
        const actionEvents = applyAction(finalAction, bot, events.length + 1)
        events.push(...actionEvents)
        /* 创建任务必须附带一条完整正文回复：模型省略正文时按任务详情结构兜底 */
        if (
          !finalText.trim() &&
          actionEvents.some((event) => event.eventType === BOT_EVENT.taskCreate)
        ) {
          finalText = buildTaskIntro(finalAction ?? {})
        }
      }
      updateMessage(placeholder.id, { content: finalText, status: 'success', events })
    }
    /* 按 id 回读：动作可能已追加同步消息，按 id 回读取本轮最新消息 */
    const finalMessage = getMessage(placeholder.id)
    if (finalMessage) {
      botHooks().notifyChanged({ type: 'message', message: finalMessage })
    }
  } catch (error) {
    if (runningMessageId) {
      updateMessage(runningMessageId, {
        status: 'error',
        error: (error as Error).message
      })
      const message = getMessage(runningMessageId)
      if (message) {
        botHooks().notifyChanged({ type: 'message', message })
      }
    }
  } finally {
    running = false
    runningMessageId = 0
    void maybeCompactMemory()
  }
}

/* 终止当前回合 */
export async function abortBotTurn(): Promise<void> {
  await abortBotRequest()
}

