/*
 * Bot 域 IPC 通道。
 * @author xuxueli 2026-12-13
 */

export const BOT_IPC = {
  get: 'desk:bot:get',
  save: 'desk:bot:save',
  messages: 'desk:bot:messages',
  send: 'desk:bot:send',
  abort: 'desk:bot:abort',
  messageRemove: 'desk:bot:message-remove',
  messageClear: 'desk:bot:message-clear',
  taskList: 'desk:bot:task-list',
  taskGet: 'desk:bot:task-get',
  taskDelete: 'desk:bot:task-delete',
  inspection: 'desk:bot:inspection',
  sessionCreate: 'desk:bot:session-create',
  changed: 'desk:bot:changed'
} as const
