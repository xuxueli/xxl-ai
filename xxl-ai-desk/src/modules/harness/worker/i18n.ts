/*
 * Harness Worker i18n 组合根：公共词条内置，这里注册 Harness 与电脑操控领域词条。
 * @author xuxueli 2026-11-29
 */

import { configureMessages } from '@modules/common/shared/i18n'
import zhHarness from '@modules/harness/i18n/zh.json'
import enHarness from '@modules/harness/i18n/en.json'
import zhComputer from '@modules/plugin/computer/i18n/zh.json'
import enComputer from '@modules/plugin/computer/i18n/en.json'

configureMessages({
  zh: { ...zhComputer, ...zhHarness },
  en: { ...enComputer, ...enHarness }
})
