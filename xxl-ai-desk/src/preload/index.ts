/*
 * 预加载入口：聚合各领域模块的 DeskApi 片段，经 contextBridge 注入 window.desk。
 * @author xuxueli 2026-11-07
 */

import { contextBridge } from 'electron'
import { appApi, shellApi, updateApi } from '@modules/platform/preload'
import { computerApi } from '@modules/plugin/computer/preload'
import { appCenterApi } from '@modules/appCenter/appCenter/preload'
import { agentApi } from '@modules/plugin/agent/preload'
import { noteApi } from '@modules/appCenter/apps/note/preload'
import { browserApi } from '@modules/toolPanel/browser/preload'
import { chatApi, sessionApi } from '@modules/chat/preload'
import { observationApi } from '@modules/toolPanel/observation/preload'
import { fileApi } from '@modules/toolPanel/file/preload'
import { gitApi } from '@modules/toolPanel/git/preload'
import { mcpApi } from '@modules/plugin/mcp/preload'
import { projectApi } from '@modules/plugin/project/preload'
import { memoryApi } from '@modules/plugin/memory/preload'
import { knowledgeApi } from '@modules/plugin/knowledge/preload'
import { providerApi } from '@modules/settings/provider/preload'
import { settingsApi } from '@modules/settings/settings/preload'
import { scheduleApi } from '@modules/schedule/preload'
import { botApi } from '@modules/appCenter/apps/bot/preload'
import { translateApi } from '@modules/appCenter/apps/translate/preload'
import { skillApi } from '@modules/plugin/skill/preload'
import { terminalApi } from '@modules/toolPanel/terminal/preload'
import type { DeskApi } from './deskApi'

const api: DeskApi = {
  app: appApi,
  computer: computerApi,
  update: updateApi,
  settings: settingsApi,
  agent: agentApi,
  provider: providerApi,
  project: projectApi,
  memory: memoryApi,
  knowledge: knowledgeApi,
  git: gitApi,
  session: sessionApi,
  chat: chatApi,
  terminal: terminalApi,
  fs: fileApi,
  shell: shellApi,
  browser: browserApi,
  mcp: mcpApi,
  skill: skillApi,
  schedule: scheduleApi,
  bot: botApi,
  translate: translateApi,
  observation: observationApi,
  note: noteApi,
  appCenter: appCenterApi
}

contextBridge.exposeInMainWorld('desk', api)
