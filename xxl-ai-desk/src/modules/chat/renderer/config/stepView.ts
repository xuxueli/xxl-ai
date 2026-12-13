/*
 * 全局步骤展示：标题 / 图标 / 参数摘要的唯一来源。
 *   - 聊天时间线与会话观测共用，避免两套工具文案；
 *   - 标题统一走 step.* 与 chat.tool.*，状态由调用方单独展示。
 * @author xuxueli 2026-12-05
 */

import { t } from '@modules/common/renderer/i18n'
import type { StepKind } from '@modules/chat/shared'

/* 步骤展示元信息 */
interface StepViewMeta {
  /* 标题文案 key */
  titleKey: string
  /* 图标组件名（已全局注册） */
  icon: string
  /* 是否在聊天时间线展示 */
  chatVisible: boolean
}

/* 步骤 → 展示元信息（新增步骤在此登记） */
export const STEP_VIEWS: Record<StepKind, StepViewMeta> = {
  thinking: { titleKey: 'chat.step.thinking', icon: 'Cpu', chatVisible: true },
  answer: { titleKey: 'chat.step.answer', icon: 'ChatLineRound', chatVisible: true },
  notice: { titleKey: 'chat.step.notice', icon: 'InfoFilled', chatVisible: true },
  retry: { titleKey: 'chat.step.retry', icon: 'RefreshRight', chatVisible: true },
  error: { titleKey: 'chat.step.error', icon: 'CircleClose', chatVisible: true },
  mcpTool: { titleKey: 'chat.tool.mcp', icon: 'Connection', chatVisible: true },
  ragSearch: { titleKey: 'chat.tool.knowledge', icon: 'Collection', chatVisible: true },
  skillLoad: { titleKey: 'chat.tool.readSkill', icon: 'Reading', chatVisible: true },
  runCommand: { titleKey: 'chat.tool.command', icon: 'Monitor', chatVisible: true },
  fileRead: { titleKey: 'chat.tool.readFile', icon: 'Document', chatVisible: true },
  fileWrite: { titleKey: 'chat.tool.writeFile', icon: 'DocumentAdd', chatVisible: true },
  fileEdit: { titleKey: 'chat.tool.editFile', icon: 'EditPen', chatVisible: true },
  fileDelete: { titleKey: 'chat.tool.deleteFile', icon: 'Delete', chatVisible: true },
  fileMove: { titleKey: 'chat.tool.moveFile', icon: 'FolderOpened', chatVisible: true },
  fileList: { titleKey: 'chat.tool.listDir', icon: 'Folder', chatVisible: true },
  fileGlob: { titleKey: 'chat.tool.glob', icon: 'Search', chatVisible: true },
  fileSearch: { titleKey: 'chat.tool.search', icon: 'Search', chatVisible: true },
  browserOpen: { titleKey: 'chat.tool.openBrowser', icon: 'Link', chatVisible: true },
  browserRead: { titleKey: 'chat.tool.readBrowser', icon: 'View', chatVisible: true },
  browserSnapshot: { titleKey: 'chat.tool.snapshotBrowser', icon: 'Document', chatVisible: true },
  browserMove: { titleKey: 'chat.tool.moveBrowser', icon: 'SetUp', chatVisible: true },
  browserClick: { titleKey: 'chat.tool.clickBrowser', icon: 'SetUp', chatVisible: true },
  browserFill: { titleKey: 'chat.tool.fillBrowser', icon: 'EditPen', chatVisible: true },
  browserType: { titleKey: 'chat.tool.typeBrowser', icon: 'EditPen', chatVisible: true },
  browserPress: { titleKey: 'chat.tool.pressBrowser', icon: 'EditPen', chatVisible: true },
  browserScroll: { titleKey: 'chat.tool.scrollBrowser', icon: 'ArrowDown', chatVisible: true },
  browserWait: { titleKey: 'chat.tool.waitBrowser', icon: 'Clock', chatVisible: true },
  browserScreenshot: { titleKey: 'chat.tool.screenshotBrowser', icon: 'Monitor', chatVisible: true },
  browserInspect: { titleKey: 'chat.tool.inspectBrowser', icon: 'WarningFilled', chatVisible: true },
  browserTabs: { titleKey: 'chat.tool.browserTabs', icon: 'FolderOpened', chatVisible: true },
  askUser: { titleKey: 'chat.tool.askUser', icon: 'ChatDotRound', chatVisible: true },
  unknownTool: { titleKey: 'chat.tool.generic', icon: 'Tools', chatVisible: true }
}

/* 参数摘要：过长截断 */
function clip(value: string, max = 72): string {
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/* 读取参数：字符串原样返回，数字转文本 */
function pick(args: Record<string, unknown> | undefined, key: string): string {
  const value = args?.[key]
  if (typeof value === 'string') {
    return value
  }
  return typeof value === 'number' ? String(value) : ''
}

/* 元素定位摘要 */
function targetDetail(args: Record<string, unknown> | undefined): string {
  const point = pick(args, 'x') && pick(args, 'y') ? `(${pick(args, 'x')}, ${pick(args, 'y')})` : ''
  return clip(pick(args, 'ref') || pick(args, 'selector') || point)
}

/* 标签页操作文案 */
const TAB_OPERATION_KEYS: Record<string, string> = {
  list: 'tabsList',
  select: 'tabsSelect',
  close: 'tabsClose'
}

/* 步骤标题 */
export function stepTitle(kind: StepKind): string {
  return t(STEP_VIEWS[kind].titleKey)
}

/* 步骤图标 */
export function stepIcon(kind: StepKind): string {
  return STEP_VIEWS[kind].icon
}

/* 是否在聊天时间线展示 */
export function stepChatVisible(kind: StepKind): boolean {
  return STEP_VIEWS[kind].chatVisible
}

/* MCP 展示名：优先运行时 label，历史数据从结构化结果还原 */
export function resolveToolLabel(label: string | undefined, details: unknown): string {
  if (label) {
    return label
  }
  const value = details as { server?: unknown; title?: unknown; tool?: unknown } | undefined
  if (typeof value?.server !== 'string' || !value.server) {
    return ''
  }
  const title =
    typeof value.title === 'string' && value.title
      ? value.title
      : typeof value.tool === 'string'
        ? value.tool
        : ''
  return title ? `${value.server} · ${title}` : value.server
}

/* 步骤参数摘要 */
export function stepDetail(
  kind: StepKind,
  args: Record<string, unknown> | undefined,
  toolLabel?: string
): string {
  switch (kind) {
    case 'mcpTool':
      return clip(toolLabel || pick(args, 'tool') || '')
    case 'ragSearch':
      return clip(pick(args, 'query'))
    case 'skillLoad':
      return clip(
        pick(args, 'name') ? `${pick(args, 'name')} / ${pick(args, 'path') || 'SKILL.md'}` : pick(args, 'path')
      )
    case 'runCommand':
      return clip(pick(args, 'command'))
    case 'fileMove':
      return clip(pick(args, 'from') ? `${pick(args, 'from')} → ${pick(args, 'to')}` : pick(args, 'from'))
    case 'fileRead':
    case 'fileWrite':
    case 'fileEdit':
    case 'fileDelete':
    case 'fileList':
      return clip(pick(args, 'path'))
    case 'fileGlob':
      return clip(pick(args, 'pattern'))
    case 'fileSearch':
      return clip(
        pick(args, 'include')
          ? `${pick(args, 'pattern')}  (${pick(args, 'include')})`
          : pick(args, 'pattern')
      )
    case 'browserOpen':
      return clip(pick(args, 'url') || pick(args, 'action'))
    case 'browserRead':
      return clip(pick(args, 'selector'))
    case 'browserMove':
    case 'browserClick':
      return targetDetail(args)
    case 'browserFill': {
      const fields = Array.isArray(args?.fields) ? args.fields.length : 0
      return fields > 0 ? t('chat.toolFields', [fields]) : ''
    }
    case 'browserType':
      return clip(pick(args, 'text'))
    case 'browserPress':
      return clip(pick(args, 'key'))
    case 'browserScroll':
      return clip(pick(args, 'direction'))
    case 'browserWait':
      return clip(pick(args, 'selector') || pick(args, 'text') || pick(args, 'url'))
    case 'browserTabs': {
      const operation = pick(args, 'operation')
      const key = TAB_OPERATION_KEYS[operation]
      const label = key ? t(`chat.tool.${key}`) : operation
      const tabId = pick(args, 'tab_id')
      return clip(tabId ? `${label} ${tabId}` : label)
    }
    case 'askUser':
      return clip(pick(args, 'title'))
    case 'unknownTool':
      return clip(pick(args, 'toolName'))
    default:
      return ''
  }
}
