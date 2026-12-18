/*
 * Bot 对话回合：组装上下文、原生工具调用循环、流式落库与动作执行。
 * @author xuxueli 2026-12-13
 */

import log from 'electron-log/main'
import { t } from '@modules/common/main/i18n'
import { getSettings } from '@modules/settings/settings/main'
import { abortTurn, runTurn } from '@modules/harness'
import { getProject } from '@modules/plugin/project/main'
import {
  BOT_CHAT_MAX_TOOL_ROUNDS,
  BOT_EVENT,
  BOT_HISTORY_LIMIT,
  type BotDTO,
  type BotEvent,
  type BotEventType,
  type BotTaskCommand,
  type BotTaskPlanStep
} from '../shared/contracts'
import type { BotChatMessage, BotToolCall } from '../shared/protocol'
import { BOT_TOOL } from '../shared/tools'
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
  toChatMessages
} from './prompt'
import { abortBotRequest, runBotChat } from './runtime'
import { createTask, initPlan, listTasks, taskCommand } from './taskService'
import { runBotTaskNow } from './supervisor'

/* 当前是否有一轮 Bot 对话 */
let running = false

/* 当前流式消息 id */
let runningMessageId = 0

/* 工具执行结果：返回给模型的文本 + 是否失败 + 需要挂在对话消息上的操作事件 */
interface ToolOutcome {
  content: string
  isError: boolean
  events: BotEvent[]
}

/* 校验并归一工具步骤：projectId 必须来自绑定项目 */
function actionSteps(bot: BotDTO, raw: unknown): BotTaskPlanStep[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const projectIds = new Set(bot.projectBindings.map((item) => item.projectId))
  const steps: BotTaskPlanStep[] = []
  raw.forEach((item, index) => {
    const source = (item ?? {}) as Record<string, unknown>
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

/* 工具失败结果 */
function toolErrorOutcome(message: string): ToolOutcome {
  return { content: message, isError: true, events: [] }
}

/* 执行 create_task 工具 */
function applyCreateTask(
  action: Record<string, unknown>,
  bot: BotDTO,
  startSeq: number
): ToolOutcome {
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
    return {
      content: JSON.stringify({ taskId: task.id, title: task.title, status: 'created' }),
      isError: false,
      events: [buildEvent(startSeq, BOT_EVENT.taskCreate, JSON.stringify({ taskId: task.id }))]
    }
  } catch (error) {
    notifyNotice((error as Error).message)
    return toolErrorOutcome((error as Error).message)
  }
}

/* 执行 task_command 工具 */
function applyTaskCommand(action: Record<string, unknown>): ToolOutcome {
  const taskId = Number(action.taskId) || 0
  const command = String(action.command ?? '') as BotTaskCommand
  if (!taskId || !['cancel', 'retry'].includes(command)) {
    return toolErrorOutcome(t('bot.error.toolArgsInvalid'))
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
    return {
      content: JSON.stringify({ taskId, command, status: 'ok' }),
      isError: false,
      events: []
    }
  } catch (error) {
    notifyNotice((error as Error).message)
    return toolErrorOutcome((error as Error).message)
  }
}

/* 执行 session_create 工具 */
function applySessionCreate(action: Record<string, unknown>, bot: BotDTO): ToolOutcome {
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
    return {
      content: JSON.stringify({
        sessionId: session.id,
        projectId: session.projectId,
        title: session.title,
        hasText: Boolean(text)
      }),
      isError: false,
      events: []
    }
  } catch (error) {
    notifyNotice((error as Error).message)
    return toolErrorOutcome((error as Error).message)
  }
}

/* 执行 session_send 工具 */
function applySessionSend(action: Record<string, unknown>, bot: BotDTO): ToolOutcome {
  const sessionId = Number(action.sessionId) || 0
  const text = String(action.text ?? '').trim()
  if (!sessionId || !text) {
    return toolErrorOutcome(t('bot.error.toolArgsInvalid'))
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
    return {
      content: JSON.stringify({ sessionId: session.id, status: 'sent' }),
      isError: false,
      events: []
    }
  } catch (error) {
    notifyNotice((error as Error).message)
    return toolErrorOutcome((error as Error).message)
  }
}

/* 执行 session_read 工具：回填绑定会话最近正文，不落 Bot 历史 */
function applySessionRead(action: Record<string, unknown>, bot: BotDTO): ToolOutcome {
  const sessionId = Number(action.sessionId) || 0
  if (!sessionId) {
    return toolErrorOutcome(t('bot.error.toolArgsInvalid'))
  }
  try {
    const transcript = readBoundSessionTranscript(bot, sessionId)
    return {
      content: buildSessionReadPrompt(sessionId, transcript),
      isError: false,
      events: []
    }
  } catch (error) {
    return toolErrorOutcome(t('bot.error.sessionReadFailed', [(error as Error).message]))
  }
}

/* 分发一次工具调用 */
function executeTool(call: BotToolCall, bot: BotDTO, startSeq: number): ToolOutcome {
  if (call.argumentsError) {
    return toolErrorOutcome(call.argumentsError)
  }
  const args = call.arguments ?? {}
  if (call.name === BOT_TOOL.createTask) {
    return applyCreateTask(args, bot, startSeq)
  }
  if (call.name === BOT_TOOL.taskCommand) {
    return applyTaskCommand(args)
  }
  if (call.name === BOT_TOOL.sessionCreate) {
    return applySessionCreate(args, bot)
  }
  if (call.name === BOT_TOOL.sessionSend) {
    return applySessionSend(args, bot)
  }
  if (call.name === BOT_TOOL.sessionRead) {
    return applySessionRead(args, bot)
  }
  return toolErrorOutcome(t('bot.error.toolArgsInvalid'))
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
  const actionEvents: BotEvent[] = []
  try {
    const userMessage = insertMessage('user', 'success', content)
    botHooks().notifyChanged({ type: 'message', message: userMessage })
    const history = listMessages(BOT_HISTORY_LIMIT)
    const placeholder = insertMessage('bot', 'running', '')
    runningMessageId = placeholder.id
    botHooks().notifyChanged({ type: 'message', message: placeholder })

    const tasks = listTasks()
    const systemPrompt = buildChatSystemPrompt(bot, tasks)
    const messages: BotChatMessage[] = toChatMessages(history)
    let fullText = ''
    let lastCreatedAction: Record<string, unknown> | null = null
    let aborted = false
    let round = 0
    for (;;) {
      round += 1
      let buffer = ''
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
          botHooks().notifyChanged({
            type: 'message-delta',
            id: placeholder.id,
            text: delta
          })
          const now = Date.now()
          if (now - lastPersist > 3000) {
            lastPersist = now
            updateMessage(placeholder.id, { content: fullText + buffer })
          }
        }
      )
      if (result.aborted) {
        aborted = true
        fullText += result.content || buffer
        updateMessage(placeholder.id, {
          content: fullText,
          status: 'aborted',
          events: actionEvents
        })
        break
      }
      const roundText = result.content || buffer
      fullText += roundText
      const toolCalls = result.toolCalls ?? []
      if (toolCalls.length === 0) {
        break
      }
      /* 工具调用轮数达到上限：不再执行，保留已有正文或给出提示 */
      if (round >= BOT_CHAT_MAX_TOOL_ROUNDS) {
        if (!fullText.trim()) {
          fullText = t('bot.error.toolRoundLimit')
        }
        break
      }
      messages.push({ role: 'assistant', content: roundText, toolCalls })
      for (const call of toolCalls) {
        const outcome = executeTool(call, bot, actionEvents.length + 2)
        if (outcome.events.length > 0) {
          actionEvents.push(...outcome.events)
          if (call.name === BOT_TOOL.createTask && !outcome.isError) {
            lastCreatedAction = call.arguments
          }
        }
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          toolName: call.name,
          content: outcome.content,
          isError: outcome.isError
        })
      }
    }
    if (!aborted) {
      /* 创建任务必须附带一条完整正文回复：模型省略正文时按任务详情结构兜底 */
      if (!fullText.trim() && lastCreatedAction) {
        fullText = buildTaskIntro(lastCreatedAction)
      }
      const events: BotEvent[] = [
        buildEvent(1, BOT_EVENT.chatReply, JSON.stringify({})),
        ...actionEvents
      ]
      updateMessage(placeholder.id, { content: fullText, status: 'success', events })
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
        error: (error as Error).message,
        events: actionEvents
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
