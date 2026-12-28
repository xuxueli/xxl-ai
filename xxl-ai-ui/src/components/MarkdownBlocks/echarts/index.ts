/**
 * MarkdownBlocks/echarts - ECharts 自定义块插件
 *
 * 一行引入即可启用：import '@/components/MarkdownBlocks/echarts'
 * 解析与渲染逻辑全部收敛在插件目录内，通用 Markdown 链路无需感知 ECharts。
 *
 * @author codingboy 2026-12-28
 */
import { defineAsyncComponent } from 'vue'
import { registerMarkdownBlock, type MarkdownBlockDefinition } from '@/utils/markdownBlocks'

export const markdownEChartsPlugin: MarkdownBlockDefinition = {
  type: 'echarts',
  languages: ['echarts', 'echart'],
  pending: true,
  component: defineAsyncComponent(() => import('./MarkdownEChart.vue'))
}

/* 插件自注册：返回注销函数，支持运行时动态卸载 */
export const unregisterMarkdownECharts = registerMarkdownBlock(markdownEChartsPlugin)
