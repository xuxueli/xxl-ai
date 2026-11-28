/*
 * Harness Worker i18n 组合根：公共词条内置，这里只注册 Harness 领域词条。
 * @author xuxueli 2026-11-29
 */

import { configureMessages } from '@modules/common/shared/i18n'
import zhHarness from '@modules/harness/i18n/zh.json'
import enHarness from '@modules/harness/i18n/en.json'

configureMessages({
  zh: zhHarness,
  en: enHarness
})
