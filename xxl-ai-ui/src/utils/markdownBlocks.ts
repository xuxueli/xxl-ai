/**
 * markdownBlocks - Markdown 自定义块插件运行时
 *
 * 提供全局可插拔注册表与通用围栏协议：注册定义把围栏语言映射为占位元素，
 * 挂载器按占位属性渲染对应 Vue 组件；通用 Markdown 渲染与视图不感知具体插件实现。
 * 新增插件只需实现组件并调用 registerMarkdownBlock，在入口一行引入插件即可生效。
 *
 * @author codingboy 2026-12-28
 */
import { shallowRef } from 'vue'
import type { Component } from 'vue'

/* 占位容器类名 */
export const MARKDOWN_BLOCK_CLASS = 'md-block'
/* 占位容器属性：块类型标识 */
export const MARKDOWN_BLOCK_TYPE_ATTR = 'data-md-block'
/* 占位容器属性：原始围栏语言 */
export const MARKDOWN_BLOCK_LANGUAGE_ATTR = 'data-md-block-language'
/* 占位容器属性：是否流式未闭合占位 */
export const MARKDOWN_BLOCK_PENDING_ATTR = 'data-md-block-pending'
/* 占位容器内源码兜底节点类名：未挂载插件时展示原始源码，挂载时作为源码载体 */
export const MARKDOWN_BLOCK_FALLBACK_CLASS = 'md-block-fallback'

/* 流式未闭合围栏标记：追加到围栏信息串，渲染时据此输出加载占位 */
const BLOCK_PENDING_MARKER = 'md-block-pending'

/**
 * Markdown 自定义块插件定义
 */
export interface MarkdownBlockDefinition {
  /* 块类型标识：写入占位属性并用于匹配渲染组件 */
  type: string
  /* 匹配的围栏语言标识：大小写不敏感，可声明多个别名 */
  languages: string[]
  /* 是否支持流式未闭合占位：开启后未闭合围栏先渲染加载态，闭合后再正常渲染 */
  pending?: boolean
  /* 渲染组件：接收 MarkdownBlockProps */
  component: Component
}

/**
 * Markdown 自定义块组件入参
 */
export interface MarkdownBlockProps {
  /* 代码块原始内容 */
  source: string
  /* 是否处于流式未闭合占位态 */
  pending: boolean
  /* 围栏声明的原始语言标识 */
  language: string
}

/* 全局插件列表：shallowRef 供渲染计算属性追踪动态注册/注销 */
const blockDefinitions = shallowRef<MarkdownBlockDefinition[]>([])

/**
 * 注册 Markdown 自定义块插件（支持运行时动态插入与卸载）
 * @param definition 插件定义
 * @returns 注销函数：调用后移除该插件
 */
export function registerMarkdownBlock(definition: MarkdownBlockDefinition): () => void {
  const type = definition.type.trim().toLowerCase()
  const languages = definition.languages.map((item) => item.trim()).filter(Boolean)
  if (!type || languages.length === 0) {
    throw new Error('markdown block type and languages are required')
  }
  /* 同类型重复注册时覆盖旧定义：兼容热更新与动态替换 */
  const normalized: MarkdownBlockDefinition = { ...definition, type, languages }
  const next = blockDefinitions.value.filter((item) => item.type !== type)
  next.push(normalized)
  blockDefinitions.value = next
  return () => {
    const current = blockDefinitions.value
    if (!current.includes(normalized)) {
      return
    }
    blockDefinitions.value = current.filter((item) => item !== normalized)
  }
}

/**
 * 获取当前已注册的自定义块定义
 */
export function getMarkdownBlocks(): MarkdownBlockDefinition[] {
  return blockDefinitions.value
}

/**
 * 按围栏语言查找自定义块定义
 * @param blocks 当前自定义块定义列表
 * @param language 围栏语言标识
 */
export function findMarkdownBlockByLanguage(
  blocks: MarkdownBlockDefinition[],
  language: string
): MarkdownBlockDefinition | undefined {
  const lower = (language ?? '').trim().toLowerCase()
  if (!lower) {
    return undefined
  }
  return blocks.find((block) => block.languages.some((item) => item.toLowerCase() === lower))
}

/* 转义 HTML 文本与属性值：占位元素仅输出协议属性，不依赖 Markdown 渲染模块 */
function escapeHtml(value: string): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * 流式文本预处理：为未闭合且支持占位的自定义块围栏追加标记
 * @param source Markdown 原文
 */
export function markPendingBlockFence(source: string): string {
  const blocks = getMarkdownBlocks()
  if (blocks.length === 0) {
    return source
  }
  const lines = source.split('\n')
  let open: { char: string; length: number; lineIndex: number; language: string } | null = null
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (!open) {
      const match = /^\s*(`{3,}|~{3,})[ \t]*([^\s`]*)/.exec(line)
      if (match) {
        open = {
          char: match[1][0],
          length: match[1].length,
          lineIndex: index,
          language: match[2] ?? ''
        }
      }
      continue
    }
    const closeMatch = /^\s*(`{3,}|~{3,})\s*$/.exec(line)
    if (closeMatch && closeMatch[1][0] === open.char && closeMatch[1].length >= open.length) {
      open = null
    }
  }
  if (!open || !findMarkdownBlockByLanguage(blocks, open.language)?.pending) {
    return source
  }
  lines[open.lineIndex] = `${lines[open.lineIndex]} ${BLOCK_PENDING_MARKER}`
  return lines.join('\n')
}

/**
 * 渲染自定义块围栏占位 HTML
 * @param lang 围栏信息串（首词为语言标识）
 * @param text 代码块原始内容
 * @returns 命中已注册插件返回占位 HTML，否则返回 null 交由普通代码块渲染
 */
export function renderMarkdownBlockFence(lang: string | undefined, text: string): string | null {
  const info = (lang ?? '').trim()
  const [rawLanguage = '', ...flags] = info.split(/\s+/)
  const block = findMarkdownBlockByLanguage(getMarkdownBlocks(), rawLanguage)
  if (!block) {
    return null
  }
  const pending = flags.includes(BLOCK_PENDING_MARKER)
  const source = text.trim()
  /* 占位内保留纯源码兜底：未挂载插件时展示原始源码，挂载时由渲染器读取文本作为源码入参 */
  return (
    `<div class="${MARKDOWN_BLOCK_CLASS}" ` +
    `${MARKDOWN_BLOCK_TYPE_ATTR}="${escapeHtml(block.type)}" ` +
    `${MARKDOWN_BLOCK_LANGUAGE_ATTR}="${escapeHtml(rawLanguage)}" ` +
    `${MARKDOWN_BLOCK_PENDING_ATTR}="${pending ? 'true' : 'false'}">` +
    `<pre class="${MARKDOWN_BLOCK_FALLBACK_CLASS}">${escapeHtml(source)}</pre>` +
    '</div>'
  )
}

/**
 * 自定义块注册签名：用于 Markdown 渲染/解析缓存键，插件动态变化时自动失效
 */
export function markdownBlocksSignature(): string {
  return getMarkdownBlocks()
    .map((block) => `${block.type}:${block.languages.join(',')}:${block.pending ? 'pending' : 'static'}`)
    .join('|')
}
