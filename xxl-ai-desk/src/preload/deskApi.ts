/*
 * DeskApi 类型聚合：由各领域模块的 preload API 契约组合而成。
 * @author xuxueli 2026-11-07
 */

import type { AppApi, ShellApi, UpdateApi } from '@modules/platform/shared'
import type { ComputerApi } from '@modules/plugin/computer/shared'
import type { AgentApi } from '@modules/plugin/agent/shared'
import type { NoteApi } from '@modules/appCenter/apps/note/shared'
import type { AppCenterApi } from '@modules/appCenter/appCenter/shared'
import type { BrowserApi } from '@modules/toolPanel/browser/shared'
import type { ChatApi, SessionApi } from '@modules/chat/shared'
import type { ObservationApi } from '@modules/toolPanel/observation/shared'
import type { FileApi } from '@modules/toolPanel/file/shared'
import type { GitApi } from '@modules/toolPanel/git/shared'
import type { McpApi } from '@modules/plugin/mcp/shared'
import type { ProjectApi } from '@modules/plugin/project/shared'
import type { MemoryApi } from '@modules/plugin/memory/shared'
import type { KnowledgeApi } from '@modules/plugin/knowledge/shared'
import type { BotApi } from '@modules/appCenter/apps/bot/shared'
import type { TranslateApi } from '@modules/appCenter/apps/translate/shared'
import type { ProviderApi } from '@modules/settings/provider/shared'
import type { ScheduleApi } from '@modules/schedule/shared'
import type { SettingsApi } from '@modules/settings/settings/shared'
import type { SkillApi } from '@modules/plugin/skill/shared'
import type { TerminalApi } from '@modules/toolPanel/terminal/shared'

export interface DeskApi {
  app: AppApi
  computer: ComputerApi
  update: UpdateApi
  settings: SettingsApi
  agent: AgentApi
  provider: ProviderApi
  project: ProjectApi
  memory: MemoryApi
  knowledge: KnowledgeApi
  bot: BotApi
  translate: TranslateApi
  git: GitApi
  session: SessionApi
  chat: ChatApi
  terminal: TerminalApi
  fs: FileApi
  shell: ShellApi
  browser: BrowserApi
  mcp: McpApi
  skill: SkillApi
  schedule: ScheduleApi
  observation: ObservationApi
  note: NoteApi
  appCenter: AppCenterApi
}
