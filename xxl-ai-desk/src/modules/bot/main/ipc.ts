/*
 * Bot 域 IPC：定义 / 对话 / 任务只读查询。
 * @author xuxueli 2026-12-13
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { SESSION_IPC } from '@modules/chat/shared'
import { abortTurn } from '@modules/harness'
import { BOT_IPC } from '../shared/ipc'
import { getBot, saveBot } from './botService'
import { configureBotRuntime } from './hooks'
import { createBoundSession } from './projectSession'
import { clearMessages, deleteMessages, listMessages } from './messageService'
import { deleteTask, getTask, listTasks } from './taskService'
import { abortBotTurn, sendBotMessage } from './turn'
import { getBotInspectionStatus, resyncBotSupervisor } from './supervisor'

export function registerBotIpc(ipc: IpcContext): void {
  configureBotRuntime({
    notifyChanged: (event) => ipc.send(BOT_IPC.changed, event),
    notifySessionChanged: (sessionId) => ipc.send(SESSION_IPC.changed, { sessionId })
  })

  ipc.handle(BOT_IPC.get, () => getBot())
  ipc.handle(BOT_IPC.save, (_event, input) => {
    const saved = saveBot(input ?? {})
    resyncBotSupervisor()
    ipc.send(BOT_IPC.changed, { type: 'definition' })
    return saved
  })
  ipc.handle(BOT_IPC.messages, (_event, limit?: number) => listMessages(limit ?? 200))
  ipc.handle(BOT_IPC.send, (_event, text: string) => {
    void sendBotMessage(String(text ?? ''))
  })
  ipc.handle(BOT_IPC.abort, () => abortBotTurn())
  ipc.handle(BOT_IPC.messageRemove, (_event, id: number) => deleteMessages([Number(id) || 0]))
  ipc.handle(BOT_IPC.messageClear, () => {
    void abortBotTurn()
    clearMessages()
  })
  ipc.handle(BOT_IPC.taskList, () => listTasks())
  ipc.handle(BOT_IPC.taskGet, (_event, id: number) => getTask(id))
  ipc.handle(BOT_IPC.taskDelete, (_event, id: number) => {
    const taskId = Number(id) || 0
    const sessionId = deleteTask(taskId)
    if (sessionId) {
      void abortTurn(sessionId)
    }
    ipc.send(BOT_IPC.changed, { type: 'task', taskId })
  })
  ipc.handle(BOT_IPC.inspection, () => getBotInspectionStatus())
  ipc.handle(BOT_IPC.sessionCreate, (_event, projectId: number) => {
    const session = createBoundSession(getBot(), Number(projectId) || 0)
    ipc.send(SESSION_IPC.changed, { sessionId: session.id })
    return { sessionId: session.id }
  })
}
