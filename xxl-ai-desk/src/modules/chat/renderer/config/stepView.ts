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
  fileGlob: { titleKey: 'chat.tool.globFiles', icon: 'Search', chatVisible: true },
  fileGrep: { titleKey: 'chat.tool.grepFiles', icon: 'Search', chatVisible: true },
  fileWrite: { titleKey: 'chat.tool.writeFile', icon: 'DocumentAdd', chatVisible: true },
  fileEdit: { titleKey: 'chat.tool.editFile', icon: 'EditPen', chatVisible: true },
  browserOpen: { titleKey: 'chat.tool.openBrowser', icon: 'Link', chatVisible: true },
  browserRead: { titleKey: 'chat.tool.readBrowser', icon: 'View', chatVisible: true },
  browserSnapshot: { titleKey: 'chat.tool.snapshotBrowser', icon: 'Document', chatVisible: true },
  browserMove: { titleKey: 'chat.tool.moveBrowser', icon: 'SetUp', chatVisible: true },
  browserDialog: { titleKey: 'chat.tool.dialogBrowser', icon: 'ChatLineSquare', chatVisible: true },
  browserClick: { titleKey: 'chat.tool.clickBrowser', icon: 'SetUp', chatVisible: true },
  browserFill: { titleKey: 'chat.tool.fillBrowser', icon: 'EditPen', chatVisible: true },
  browserKeyboard: { titleKey: 'chat.tool.keyboardBrowser', icon: 'EditPen', chatVisible: true },
  browserDrag: { titleKey: 'chat.tool.dragBrowser', icon: 'Rank', chatVisible: true },
  browserScroll: { titleKey: 'chat.tool.scrollBrowser', icon: 'ArrowDown', chatVisible: true },
  browserUpload: { titleKey: 'chat.tool.uploadBrowser', icon: 'Upload', chatVisible: true },
  browserWait: { titleKey: 'chat.tool.waitBrowser', icon: 'Clock', chatVisible: true },
  browserScreenshot: { titleKey: 'chat.tool.screenshotBrowser', icon: 'Monitor', chatVisible: true },
  browserInspect: { titleKey: 'chat.tool.inspectBrowser', icon: 'WarningFilled', chatVisible: true },
  computerDisplays: { titleKey: 'chat.tool.computerDisplays', icon: 'Monitor', chatVisible: true },
  computerScreenshot: { titleKey: 'chat.tool.computerScreenshot', icon: 'Camera', chatVisible: true },
  computerCursor: { titleKey: 'chat.tool.computerCursor', icon: 'Aim', chatVisible: true },
  computerBatch: { titleKey: 'chat.tool.computerBatch', icon: 'Operation', chatVisible: true },
  computerClick: { titleKey: 'chat.tool.computerClick', icon: 'Pointer', chatVisible: true },
  computerMove: { titleKey: 'chat.tool.computerMove', icon: 'SetUp', chatVisible: true },
  computerKeyboard: { titleKey: 'chat.tool.computerKeyboard', icon: 'EditPen', chatVisible: true },
  computerScroll: { titleKey: 'chat.tool.computerScroll', icon: 'ArrowDown', chatVisible: true },
  computerDrag: { titleKey: 'chat.tool.computerDrag', icon: 'Rank', chatVisible: true },
  computerWait: { titleKey: 'chat.tool.computerWait', icon: 'Clock', chatVisible: true },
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
    case 'fileGlob':
    case 'fileGrep':
      return clip(pick(args, 'pattern') || pick(args, 'path'))
    case 'fileRead':
    case 'fileWrite':
    case 'fileEdit':
      return clip(pick(args, 'path'))
    case 'browserOpen':
      return clip(pick(args, 'url') || pick(args, 'tab_id') || pick(args, 'action'))
    case 'browserRead':
      return clip(pick(args, 'selector'))
    case 'browserMove':
    case 'browserClick':
      return targetDetail(args)
    case 'browserDialog':
      return clip(pick(args, 'dialog_action') || pick(args, 'prompt_text'))
    case 'browserFill': {
      const fields = Array.isArray(args?.fields) ? args.fields.length : 0
      return fields > 0 ? t('chat.toolFields', [fields]) : ''
    }
    case 'browserKeyboard':
      return clip(pick(args, 'key') || pick(args, 'text'))
    case 'browserDrag':
      return clip(
        pick(args, 'from_ref') ||
          pick(args, 'from_selector') ||
          pick(args, 'from_x') ||
          pick(args, 'to_ref') ||
          pick(args, 'to_selector') ||
          pick(args, 'to_x')
      )
    case 'browserScroll':
      return clip(targetDetail(args) || pick(args, 'direction'))
    case 'browserUpload': {
      const files = Array.isArray(args?.files) ? args.files : []
      return clip(files.join(', '))
    }
    case 'browserWait':
      return clip(pick(args, 'selector') || pick(args, 'text') || pick(args, 'wait_url'))
    case 'computerDisplays':
      return ''
    case 'computerScreenshot':
    case 'computerCursor':
      return clip(pick(args, 'display'))
    case 'computerMove':
    case 'computerClick':
      return clip(
        pick(args, 'x') && pick(args, 'y') ? `${pick(args, 'x')}, ${pick(args, 'y')}` : pick(args, 'display')
      )
    case 'computerDrag':
      return clip(
        pick(args, 'from_x') && pick(args, 'to_x')
          ? `(${pick(args, 'from_x')}, ${pick(args, 'from_y')}) -> (${pick(args, 'to_x')}, ${pick(args, 'to_y')})`
          : ''
      )
    case 'computerScroll':
      return clip(pick(args, 'direction'))
    case 'computerKeyboard':
      return clip(pick(args, 'text') || pick(args, 'keys'))
    case 'computerWait':
      return clip(pick(args, 'duration_ms'))
    case 'askUser':
      return clip(pick(args, 'title'))
    case 'unknownTool':
      return clip(pick(args, 'toolName'))
    default:
      return ''
  }
}
