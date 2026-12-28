/**
 * MarkdownBlocks/mermaid - Mermaid 自定义块插件
 *
 * 一行引入即可启用：import '@/components/MarkdownBlocks/mermaid'
 * 语法解析与 SVG 渲染全部收敛在插件目录内，通用 Markdown 链路无需感知 Mermaid。
 *
 * @author codingboy 2026-12-28
 */
import { defineAsyncComponent } from 'vue'
import { registerMarkdownBlock, type MarkdownBlockDefinition } from '@/utils/markdownBlocks'

export const markdownMermaidPlugin: MarkdownBlockDefinition = {
  type: 'mermaid',
  languages: ['mermaid'],
  pending: true,
  component: defineAsyncComponent(() => import('./MarkdownMermaid.vue'))
}

/* 插件自注册：返回注销函数，支持运行时动态卸载 */
export const unregisterMarkdownMermaid = registerMarkdownBlock(markdownMermaidPlugin)
