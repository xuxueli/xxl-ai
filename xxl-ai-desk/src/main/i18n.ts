/*
 * 主进程 i18n 组合根：注册各领域词条，供 service / 运行时使用。
 * @author xuxueli 2026-11-07
 */

import { configureMessages } from '@modules/common/shared/i18n'
import zhAgent from '@modules/plugin/agent/i18n/zh.json'
import zhComputer from '@modules/plugin/computer/i18n/zh.json'
import enComputer from '@modules/plugin/computer/i18n/en.json'
import zhHarness from '@modules/harness/i18n/zh.json'
import enAgent from '@modules/plugin/agent/i18n/en.json'
import enHarness from '@modules/harness/i18n/en.json'
import zhApp from '@modules/platform/i18n/zh.json'
import enApp from '@modules/platform/i18n/en.json'
import zhChat from '@modules/chat/i18n/zh.json'
import enChat from '@modules/chat/i18n/en.json'
import zhGit from '@modules/toolPanel/git/i18n/zh.json'
import enGit from '@modules/toolPanel/git/i18n/en.json'
import zhPlugin from '@modules/plugin/plugin/i18n/zh.json'
import enPlugin from '@modules/plugin/plugin/i18n/en.json'
import zhProject from '@modules/plugin/project/i18n/zh.json'
import zhKnowledge from '@modules/plugin/knowledge/i18n/zh.json'
import enProject from '@modules/plugin/project/i18n/en.json'
import enKnowledge from '@modules/plugin/knowledge/i18n/en.json'
import zhSchedule from '@modules/schedule/i18n/zh.json'
import enSchedule from '@modules/schedule/i18n/en.json'
import zhSettings from '@modules/settings/settings/i18n/zh.json'
import enSettings from '@modules/settings/settings/i18n/en.json'
import zhToolPanel from '@modules/toolPanel/toolPanel/i18n/zh.json'
import zhBot from '@modules/appCenter/apps/bot/i18n/zh.json'
import enToolPanel from '@modules/toolPanel/toolPanel/i18n/en.json'
import enBot from '@modules/appCenter/apps/bot/i18n/en.json'
import zhTranslate from '@modules/appCenter/apps/translate/i18n/zh.json'
import enTranslate from '@modules/appCenter/apps/translate/i18n/en.json'

configureMessages({
  zh: { ...zhAgent, ...zhComputer, ...zhHarness, ...zhApp, ...zhChat, ...zhGit, ...zhPlugin, ...zhProject, ...zhKnowledge, ...zhSchedule, ...zhSettings, ...zhToolPanel, ...zhBot, ...zhTranslate },
  en: { ...enAgent, ...enComputer, ...enHarness, ...enApp, ...enChat, ...enGit, ...enPlugin, ...enProject, ...enKnowledge, ...enSchedule, ...enSettings, ...enToolPanel, ...enBot, ...enTranslate }
})
