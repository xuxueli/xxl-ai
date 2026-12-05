/**
 * 步骤展示注册表：事件名 / 图标 / 参数摘要的唯一来源。
 * 对齐 Desk 的 STEP_KINDS + STEP_VIEWS，新增步骤在此登记，禁止在组件内散落文案。
 */

import { t } from '@/i18n'

/** i18n 合法 key */
type I18nKey = Parameters<typeof t>[0]

/** 步骤类型：思考 / 正文 / 提示 / 错误 + 云版内置工具 + MCP */
export const STEP_KINDS = [
  'thinking',
  'answer',
  'notice',
  'error',
  'mcpTool',
  'skillLoad',
  'runCommand',
  'commandOutput',
  'killCommand',
  'fileRead',
  'fileWrite',
  'fileEdit',
  'fileList',
  'fileGlob',
  'fileSearch',
  'unknownTool'
] as const

export type StepKind = (typeof STEP_KINDS)[number]

/** 步骤展示元信息 */
interface StepViewMeta {
  /** 标题文案 key */
  titleKey: I18nKey
  /** 图标组件名（Element Plus 图标已全局注册） */
  icon: string
}

/** 步骤类型 → 展示元信息 */
const STEP_VIEWS: Record<StepKind, StepViewMeta> = {
  thinking: { titleKey: 'business.chat.step.thinking', icon: 'Cpu' },
  answer: { titleKey: 'business.chat.step.answer', icon: 'ChatLineRound' },
  notice: { titleKey: 'business.chat.step.notice', icon: 'InfoFilled' },
  error: { titleKey: 'business.chat.step.error', icon: 'CircleClose' },
  mcpTool: { titleKey: 'business.chat.tool.mcp', icon: 'Connection' },
  skillLoad: { titleKey: 'business.chat.tool.readSkill', icon: 'Reading' },
  runCommand: { titleKey: 'business.chat.tool.command', icon: 'Monitor' },
  commandOutput: { titleKey: 'business.chat.tool.commandOutput', icon: 'Monitor' },
  killCommand: { titleKey: 'business.chat.tool.killCommand', icon: 'CircleClose' },
  fileRead: { titleKey: 'business.chat.tool.readFile', icon: 'Document' },
  fileWrite: { titleKey: 'business.chat.tool.writeFile', icon: 'DocumentAdd' },
  fileEdit: { titleKey: 'business.chat.tool.editFile', icon: 'EditPen' },
  fileList: { titleKey: 'business.chat.tool.listDir', icon: 'Folder' },
  fileGlob: { titleKey: 'business.chat.tool.glob', icon: 'Search' },
  fileSearch: { titleKey: 'business.chat.tool.search', icon: 'Search' },
  unknownTool: { titleKey: 'business.chat.tool.generic', icon: 'Tools' }
}

/** 云版内置工具名 → 步骤类型（与 RuntimeToolFactory 注册名一致） */
const TOOL_KIND_BY_NAME: Record<string, StepKind> = {
  Read: 'fileRead',
  Write: 'fileWrite',
  Edit: 'fileEdit',
  ListDirectory: 'fileList',
  Glob: 'fileGlob',
  Grep: 'fileSearch',
  Bash: 'runCommand',
  BashOutput: 'commandOutput',
  KillShell: 'killCommand',
  Skill: 'skillLoad'
}

/** 工具入参（模型生成的 JSON 对象） */
type ToolArgs = Record<string, unknown>

/** 参数摘要过长时截断，避免撑破单行 */
function clip(value: string, max = 72): string {
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** 读取参数：字符串原样返回，数字转文本，其它类型返回空串 */
function pick(args: ToolArgs, key: string): string {
  const value = args[key]
  if (typeof value === 'string') return value
  return typeof value === 'number' ? String(value) : ''
}

/** 步骤标题 */
export function stepTitle(kind: StepKind): string {
  return t(STEP_VIEWS[kind].titleKey)
}

/** 步骤图标 */
export function stepIcon(kind: StepKind): string {
  return STEP_VIEWS[kind].icon
}

/** 工具注册名 → 步骤类型：MCP 工具统一为 mcpTool，内置工具按注册名映射 */
export function resolveToolStepKind(toolName: string): StepKind {
  if (toolName.includes('__')) {
    return 'mcpTool'
  }
  return TOOL_KIND_BY_NAME[toolName] ?? 'unknownTool'
}

/** 步骤参数摘要 */
export function stepDetail(kind: StepKind, args: ToolArgs, label?: string, toolName?: string): string {
  switch (kind) {
    case 'mcpTool': {
      if (label) return clip(label)
      const parts = (toolName ?? '').split('__')
      return clip(parts.length > 1 ? `${parts[0]} · ${parts.slice(1).join('_')}` : (toolName ?? ''))
    }
    case 'skillLoad': {
      const name = pick(args, 'name')
      const path = pick(args, 'path')
      return clip(name ? `${name} / ${path || 'SKILL.md'}` : path || pick(args, 'command'))
    }
    case 'runCommand':
      return clip(pick(args, 'command'))
    case 'commandOutput':
    case 'killCommand':
      return clip(pick(args, 'bash_id'))
    case 'fileRead':
    case 'fileWrite':
    case 'fileEdit':
    case 'fileList':
      return clip(pick(args, 'filePath') || pick(args, 'path'))
    case 'fileGlob':
      return clip(pick(args, 'pattern'))
    case 'fileSearch': {
      const pattern = pick(args, 'pattern')
      const path = pick(args, 'path')
      return clip(path ? `${pattern}  (${path})` : pattern)
    }
    case 'unknownTool':
      return clip(toolName ?? '')
    default:
      return ''
  }
}
