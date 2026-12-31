/* 国际化组合根：装配公共词条与各领域词条，注册到 common 的 i18n 单例 */
import { i18n, registerMessages, setLanguage, t } from '@modules/common/renderer/i18n'
import zhCommon from '@modules/common/shared/i18n/locales/zh.json'
import enCommon from '@modules/common/shared/i18n/locales/en.json'
import zhAgent from '@modules/plugin/agent/i18n/zh.json'
import enAgent from '@modules/plugin/agent/i18n/en.json'
import zhComputer from '@modules/plugin/computer/i18n/zh.json'
import enComputer from '@modules/plugin/computer/i18n/en.json'
import zhApp from '@modules/platform/i18n/zh.json'
import enApp from '@modules/platform/i18n/en.json'
import zhAppCenter from '@modules/appCenter/appCenter/i18n/zh.json'
import enAppCenter from '@modules/appCenter/appCenter/i18n/en.json'
import zhNote from '@modules/appCenter/apps/note/i18n/zh.json'
import enNote from '@modules/appCenter/apps/note/i18n/en.json'
import zhToolbox from '@modules/appCenter/apps/toolbox/i18n/zh.json'
import enToolbox from '@modules/appCenter/apps/toolbox/i18n/en.json'
import zhTranslate from '@modules/appCenter/apps/translate/i18n/zh.json'
import enTranslate from '@modules/appCenter/apps/translate/i18n/en.json'
import zhBrowser from '@modules/toolPanel/browser/i18n/zh.json'
import enBrowser from '@modules/toolPanel/browser/i18n/en.json'
import zhChat from '@modules/chat/i18n/zh.json'
import enChat from '@modules/chat/i18n/en.json'
import zhGit from '@modules/toolPanel/git/i18n/zh.json'
import enGit from '@modules/toolPanel/git/i18n/en.json'
import zhPlugin from '@modules/plugin/plugin/i18n/zh.json'
import enPlugin from '@modules/plugin/plugin/i18n/en.json'
import zhProject from '@modules/plugin/project/i18n/zh.json'
import enProject from '@modules/plugin/project/i18n/en.json'
import zhMemory from '@modules/plugin/memory/i18n/zh.json'
import enMemory from '@modules/plugin/memory/i18n/en.json'
import zhKnowledge from '@modules/plugin/knowledge/i18n/zh.json'
import enKnowledge from '@modules/plugin/knowledge/i18n/en.json'
import zhSchedule from '@modules/schedule/i18n/zh.json'
import enSchedule from '@modules/schedule/i18n/en.json'
import zhSettings from '@modules/settings/settings/i18n/zh.json'
import enSettings from '@modules/settings/settings/i18n/en.json'
import zhToolPanel from '@modules/toolPanel/toolPanel/i18n/zh.json'
import zhBot from '@modules/appCenter/apps/bot/i18n/zh.json'
import enToolPanel from '@modules/toolPanel/toolPanel/i18n/en.json'
import enBot from '@modules/appCenter/apps/bot/i18n/en.json'

/* 词条装配：公共词条在前，领域词条按模块顺序合并 */
registerMessages({
  zh: {
    ...zhCommon,
    ...zhAgent,
    ...zhComputer,
    ...zhApp,
    ...zhAppCenter,
    ...zhNote,
    ...zhToolbox,
    ...zhTranslate,
    ...zhBrowser,
    ...zhChat,
    ...zhGit,
    ...zhPlugin,
    ...zhProject,
    ...zhMemory,
    ...zhKnowledge,
    ...zhSchedule,
    ...zhSettings,
    ...zhToolPanel,
    ...zhBot
  },
  en: {
    ...enCommon,
    ...enAgent,
    ...enComputer,
    ...enApp,
    ...enAppCenter,
    ...enNote,
    ...enToolbox,
    ...enTranslate,
    ...enBrowser,
    ...enChat,
    ...enGit,
    ...enPlugin,
    ...enProject,
    ...enMemory,
    ...enKnowledge,
    ...enSchedule,
    ...enSettings,
    ...enToolPanel,
    ...enBot
  }
})

export { i18n, setLanguage, t }
