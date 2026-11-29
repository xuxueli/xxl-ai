/*
 * 会话观测展示工具：会话消息 / 模型通讯的列表摘要、状态文案与 JSON 格式化。
 *   - 纯函数 + i18n 文案，供列表与详情弹窗复用，避免各组件重复解析内容块；
 *   - 内容块为运行时消息结构，脏数据统一按空数组处理。
 *
 * @author xuxueli 2026-11-02
 */

import { t } from '@modules/common/renderer/i18n'
import type { LlmTraceDTO } from '@modules/toolPanel/observation/shared'
import type { StoredMessage } from '@modules/chat/shared'

/* 摘要类型：正文 / 思考 / 工具 / 图片 / 失败 / 空 */
export type PreviewKind = 'text' | 'thinking' | 'tool' | 'image' | 'error' | 'empty'

/* 列表摘要里的单次工具调用：名称 + 参数摘要，避免整段 JSON 挤压正文 */
export interface PreviewTool {
  name: string
  detail: string
  isError: boolean
}

/* 列表摘要 */
export interface Preview {
  kind: PreviewKind
  text: string
  /* 工具调用明细（仅 kind === 'tool'） */
  tools?: PreviewTool[]
}

/* 摘要正文长度上限：超出截断，避免长 Markdown 整段进入列表 DOM */
const PREVIEW_TEXT_MAX = 300

/* 工具参数摘要长度上限 */
const PREVIEW_TOOL_DETAIL_MAX = 80

/* 工具参数优先展示的字段（各内置工具的主要入参） */
const TOOL_DETAIL_KEYS = ['command', 'file_path', 'path', 'pattern', 'query', 'url', 'name', 'description']

/* 内容块最小结构（只取展示需要的字段） */
interface ContentBlock {
  type?: string
  text?: string
  thinking?: string
  name?: string
}

/* 解析消息 JSON 中的内容块：无法解析时按空数组处理 */
function parseContentBlocks(raw: string): ContentBlock[] {
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as { content?: unknown }
    return Array.isArray(parsed.content) ? (parsed.content as ContentBlock[]) : []
  } catch {
    return []
  }
}

/* 拼接指定类型内容块的文本 */
function joinBlocks(blocks: ContentBlock[], type: 'text' | 'thinking'): string {
  return blocks
    .filter((block) => block.type === type)
    .map((block) => (type === 'text' ? block.text : block.thinking) ?? '')
    .join('')
    .trim()
}

/* 压缩空白并把超长文本截断，列表只保留可读的一小段 */
function clampText(value: string, limit = PREVIEW_TEXT_MAX): string {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

/* Markdown → 单行纯文本：去掉标题 / 强调 / 链接 / 列表等标记，避免列表里出现生涩语法 */
function toPlainText(markdown: string): string {
  return clampText(
    markdown
      /* 围栏代码块折叠为占位标记，避免摘要被代码占满 */
      .replace(/```[\s\S]*?```/g, ` ${t('toolPanel.observation.codeBlock')} `)
      .replace(/~~~[\s\S]*?~~~/g, ` ${t('toolPanel.observation.codeBlock')} `)
      .replace(/`([^`\n]*)`/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/^\s{0,3}>\s?/gm, '')
      .replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+/gm, '')
      .replace(/^\s{0,3}(?:[-*_]\s*){3,}$/gm, ' ')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/\|/g, ' ')
  )
}

/* 工具参数摘要：按主要入参字段取首个字符串，回落到任意字符串参数 */
function toolArgSummary(args: unknown): string {
  if (!args) {
    return ''
  }
  if (typeof args === 'string') {
    return clampText(args, PREVIEW_TOOL_DETAIL_MAX)
  }
  if (typeof args !== 'object') {
    return ''
  }
  const record = args as Record<string, unknown>
  for (const key of TOOL_DETAIL_KEYS) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) {
      return clampText(value, PREVIEW_TOOL_DETAIL_MAX)
    }
  }
  for (const value of Object.values(record)) {
    if (typeof value === 'string' && value.trim()) {
      return clampText(value, PREVIEW_TOOL_DETAIL_MAX)
    }
  }
  return ''
}

/* 会话消息摘要：正文 → 思考 → 工具调用 → 图片 → 空 */
export function previewOfMessage(item: StoredMessage): Preview {
  const text = toPlainText(item.content)
  if (text) {
    return { kind: 'text', text }
  }
  const blocks = parseContentBlocks(item.data)
  const thinking = joinBlocks(blocks, 'thinking')
  if (thinking) {
    return { kind: 'thinking', text: clampText(thinking) }
  }
  const tools = blocks
    .filter((block) => block.type === 'toolCall')
    .map((block) => block.name ?? '')
    .filter(Boolean)
  if (tools.length > 0) {
    return { kind: 'tool', text: clampText(tools.join(' · ')) }
  }
  if (blocks.some((block) => block.type === 'image')) {
    return { kind: 'image', text: '' }
  }
  return { kind: 'empty', text: t('toolPanel.observation.emptyContent') }
}

/* 模型通讯摘要：错误 → 工具调用 → 正文 → 思考 → 状态 / 空 */
export function previewOfTrace(item: LlmTraceDTO): Preview {
  if (item.error) {
    return { kind: 'error', text: clampText(item.error) }
  }
  /* 工具调用优先：这次通讯的主要动作是请求执行工具，正文多为引导语 */
  if (item.toolCalls.length > 0) {
    const tools = item.toolCalls.map((tool) => ({
      name: tool.toolName,
      detail: toolArgSummary(tool.args),
      isError: tool.isError
    }))
    return {
      kind: 'tool',
      text: clampText(tools.map((tool) => (tool.detail ? `${tool.name} ${tool.detail}` : tool.name)).join(' · ')),
      tools
    }
  }
  const blocks = parseContentBlocks(item.response)
  const text = toPlainText(joinBlocks(blocks, 'text'))
  if (text) {
    return { kind: 'text', text }
  }
  const thinking = joinBlocks(blocks, 'thinking')
  if (thinking) {
    return { kind: 'thinking', text: clampText(thinking) }
  }
  return item.status === 'success'
    ? { kind: 'empty', text: t('toolPanel.observation.emptyContent') }
    : { kind: 'error', text: traceStatusText(item.status) }
}

/* 模型通讯摘要标签：正文单列为「回复」，工具单列为「调用工具」 */
export function tracePreviewTag(kind: PreviewKind): string {
  if (kind === 'text') {
    return t('toolPanel.observation.reply')
  }
  if (kind === 'tool') {
    return t('toolPanel.observation.toolCall')
  }
  return previewTag(kind)
}

/* 摘要标签：正文与空态不展示 */
export function previewTag(kind: PreviewKind): string {
  if (kind === 'thinking') {
    return t('toolPanel.observation.thinking')
  }
  if (kind === 'tool') {
    return t('toolPanel.observation.tools')
  }
  if (kind === 'image') {
    return t('toolPanel.observation.image')
  }
  return kind === 'error' ? t('toolPanel.observation.statusError') : ''
}

/* 通讯状态文案 */
export function traceStatusText(status: LlmTraceDTO['status']): string {
  if (status === 'error') {
    return t('toolPanel.observation.statusError')
  }
  return status === 'aborted' ? t('toolPanel.observation.statusAborted') : t('toolPanel.observation.statusSuccess')
}

/* 通讯来源文案：对话 / 记忆生成 / 会话摘要 */
export function tracePhaseText(phase: LlmTraceDTO['phase']): string {
  if (phase === 'memory') {
    return t('toolPanel.observation.phaseMemory')
  }
  return phase === 'summary'
    ? t('toolPanel.observation.phaseSummary')
    : t('toolPanel.observation.phaseChat')
}

/* JSON 美化：不可解析时原样展示 */
export function prettyJson(value: string): string {
  if (!value) {
    return ''
  }
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

/* 任意值美化（工具参数） */
export function prettyValue(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? ''
  } catch {
    return String(value)
  }
}
