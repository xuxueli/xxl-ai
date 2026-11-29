/**
 * 工具调用展示视图：把运行时工具名与原始参数翻译成可读标题与参数摘要。
 */

import { t } from '@/i18n'
import type { ToolCallState } from '../types'

/** 工具展示视图 */
export interface ToolView {
  /** 图标组件名（Element Plus 图标已全局注册） */
  icon: string
  /** 本地化动作标题 */
  title: string
  /** 关键参数摘要 */
  detail: string
}

/** 工具入参（模型生成的 JSON 对象） */
type ToolArgs = Record<string, unknown>

/** 工具标题文案 key（限定已登记的展示项） */
type ToolTitleKey = 'read' | 'write' | 'edit' | 'listDir' | 'glob' | 'grep' | 'bash' | 'bashOutput' | 'killShell' | 'skill'

/** 展示元信息：标题文案 key、图标与参数摘要生成器 */
interface ToolViewMeta {
  titleKey: ToolTitleKey
  icon: string
  detail: (args: ToolArgs) => string
}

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

/** 文件路径摘要 */
function pathDetail(args: ToolArgs): string {
  return clip(pick(args, 'filePath') || pick(args, 'path'))
}

/** 工具名 → 展示元信息（云端运行时工具名首字母大写） */
const TOOL_VIEWS: Record<string, ToolViewMeta> = {
  Read: { titleKey: 'read', icon: 'Document', detail: pathDetail },
  Write: { titleKey: 'write', icon: 'DocumentAdd', detail: pathDetail },
  Edit: { titleKey: 'edit', icon: 'EditPen', detail: pathDetail },
  ListDirectory: { titleKey: 'listDir', icon: 'Folder', detail: pathDetail },
  Glob: { titleKey: 'glob', icon: 'Search', detail: (args) => clip(pick(args, 'pattern')) },
  Grep: {
    titleKey: 'grep',
    icon: 'Search',
    detail: (args) => {
      const pattern = pick(args, 'pattern')
      const path = pick(args, 'path')
      return clip(path ? `${pattern}  (${path})` : pattern)
    }
  },
  Bash: { titleKey: 'bash', icon: 'Monitor', detail: (args) => clip(pick(args, 'command')) },
  BashOutput: { titleKey: 'bashOutput', icon: 'Monitor', detail: (args) => clip(pick(args, 'bash_id')) },
  KillShell: { titleKey: 'killShell', icon: 'CircleClose', detail: (args) => clip(pick(args, 'bash_id')) },
  Skill: { titleKey: 'skill', icon: 'Reading', detail: (args) => clip(pick(args, 'command')) }
}

/** 解析工具入参 JSON（非 JSON 或空值返回空对象） */
function parseArgs(args: string | undefined): ToolArgs {
  if (!args) return {}
  try {
    const value = JSON.parse(args)
    return value && typeof value === 'object' ? (value as ToolArgs) : {}
  } catch {
    return {}
  }
}

/** 生成工具调用的展示视图 */
export function toolView(tool: ToolCallState): ToolView {
  const meta = TOOL_VIEWS[tool.name]
  // MCP 工具：名称形如「服务名__工具名」，标题统一为 MCP 工具，详情优先用后端下发的真实展示名
  if (!meta && tool.name.includes('__')) {
    const [service, ...rest] = tool.name.split('__')
    return {
      icon: 'Connection',
      title: t('business.chat.tool.mcp'),
      detail: clip(tool.label || `${service} · ${rest.join('_')}`)
    }
  }
  const args = parseArgs(tool.args)
  // 未知工具回退为通用标题，原始工具名放入摘要，避免界面出现纯英文标题
  return {
    icon: meta?.icon ?? 'Tools',
    title: meta ? t(`business.chat.tool.${meta.titleKey}`) : t('business.chat.tool.generic'),
    detail: meta ? meta.detail(args) : clip(tool.name)
  }
}

/** 工具参数 → 格式化的 JSON 文本（展开查看用） */
export function toolArgsText(args: string | undefined): string {
  if (!args) return ''
  try {
    return JSON.stringify(JSON.parse(args), null, 2)
  } catch {
    return args
  }
}
