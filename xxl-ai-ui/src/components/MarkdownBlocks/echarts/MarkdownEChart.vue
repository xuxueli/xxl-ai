<!--
  MarkdownEChart（Markdown ECharts 图表）
  作为 Markdown 自定义块组件渲染 echarts 代码块：配置解析与校验、亮暗主题自适应、默认预览并支持查看源码、复制配置、下载图片与全屏查看；
  流式未闭合代码块展示加载占位，解析或渲染失败时降级为可复制源码的错误提示。
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import type { ECharts, EChartsCoreOption } from 'echarts'
import { Check, CopyDocument, Download, FullScreen, Close, View, Warning } from '@element-plus/icons-vue'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'
import { getEChartsTheme, isDarkChartContainer, normalizeEChartsOption, parseEChartsOption } from './echarts'
import type { MarkdownBlockProps } from '@/utils/markdownBlocks'

const props = defineProps<MarkdownBlockProps>()

/** 配置解析结果：error 有值时走错误降级块 */
const parsed = computed<{ option: EChartsCoreOption | null; error: string }>(() => {
  if (props.pending) {
    return { option: null, error: '' }
  }
  try {
    return { option: parseEChartsOption(props.source), error: '' }
  } catch (error) {
    return { option: null, error: error instanceof Error ? error.message : t('business.chat.echart.invalidConfig') }
  }
})

/** 图表实例初始化异常（如 option 结构不被 ECharts 接受） */
const renderError = ref('')

/** 最终错误文案：解析失败优先展示具体原因 */
const error = computed(() => parsed.value.error || renderError.value)

/** 图表卡片容器：图片下载与全屏切换的根节点 */
const cardRef = ref<HTMLElement | null>(null)
/** ECharts 画布容器 */
const chartRef = ref<HTMLElement | null>(null)

/** 是否暗色主题：主题变化时重建图表实例 */
let currentDark = false

/** 展示模式：默认预览，可切换查看源码 */
const viewMode = ref<'preview' | 'source'>('preview')

/** 切换预览 / 源码模式：切回预览后重算画布尺寸 */
function toggleViewMode(): void {
  viewMode.value = viewMode.value === 'preview' ? 'source' : 'preview'
  if (viewMode.value === 'preview') {
    void nextTick(() => chart?.resize())
  }
}

/** 是否已复制配置 */
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

/** 是否处于全屏态 */
const isFullscreen = ref(false)

/** ECharts 实例与尺寸/主题监听 */
let chart: ECharts | null = null
let resizeObserver: ResizeObserver | null = null
let resizeFrame = 0
let themeObserver: MutationObserver | null = null

/** 销毁图表实例与尺寸/主题监听（保留错误态可复制源码） */
function disposeChart(): void {
  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = 0
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  themeObserver?.disconnect()
  themeObserver = null
  chart?.dispose()
  chart = null
}

/** 监听容器尺寸变化：自适应面板宽度、窗口缩放与全屏切换 */
function observeSize(element: HTMLElement): void {
  resizeObserver = new ResizeObserver(() => {
    if (!chart) {
      return
    }
    if (resizeFrame) {
      cancelAnimationFrame(resizeFrame)
    }
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0
      chart?.resize()
    })
  })
  resizeObserver.observe(element)
}

/** 监听容器祖先节点的 class 变化，切换深/浅色主题时重建图表 */
function observeTheme(element: HTMLElement): void {
  const observer = new MutationObserver(() => {
    const target = chartRef.value
    if (!target || props.pending || error.value) {
      return
    }
    if (isDarkChartContainer(target) !== currentDark) {
      initChart()
    }
  })
  let node: HTMLElement | null = element
  while (node) {
    observer.observe(node, { attributes: true, attributeFilter: ['class'] })
    if (node === document.documentElement) {
      break
    }
    node = node.parentElement
  }
  themeObserver = observer
}

/** 初始化图表：按当前主题注册 ECharts 实例并写入规范化后的 option */
function initChart(): void {
  disposeChart()
  renderError.value = ''
  if (props.pending || parsed.value.error) {
    return
  }
  const element = chartRef.value
  if (!element) {
    return
  }
  try {
    currentDark = isDarkChartContainer(element)
    chart = echarts.init(element, getEChartsTheme(currentDark), { renderer: 'canvas' })
    chart.setOption(normalizeEChartsOption(parsed.value.option as EChartsCoreOption), { notMerge: true })
    observeSize(element)
    observeTheme(element)
    isFullscreen.value = document.fullscreenElement === cardRef.value
  } catch {
    disposeChart()
    renderError.value = t('business.chat.echart.renderFailed')
  }
}

/** 复制代码块配置：按钮短暂切换为已复制态 */
async function handleCopy(): Promise<void> {
  const ok = await copyText(props.source)
  if (!ok) {
    modal.msgError(t('business.chat.copyFailed'))
    return
  }
  copied.value = true
  if (copiedTimer) {
    clearTimeout(copiedTimer)
  }
  copiedTimer = setTimeout(() => {
    copied.value = false
    copiedTimer = undefined
  }, 1500)
}

/** 下载图表图片：按当前主题补背景色，避免透明背景在深色/浅色查看器中失真 */
function handleDownload(): void {
  if (!chart) {
    return
  }
  try {
    const url = chart.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: currentDark ? '#171a21' : '#ffffff'
    })
    const link = document.createElement('a')
    link.href = url
    link.download = `echarts-${Date.now()}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  } catch {
    modal.msgError(t('business.chat.echart.downloadFailed'))
  }
}

/** 切换全屏：浏览器全屏仅渲染卡片子树，工具栏与画布随卡片一起展示 */
async function toggleFullscreen(): Promise<void> {
  const element = cardRef.value
  if (!element) {
    return
  }
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else {
      await element.requestFullscreen()
    }
  } catch {
    modal.msgError(t('business.chat.echart.fullscreenFailed'))
  }
}

/** 全屏状态变化：更新按钮图标并触发画布重算尺寸 */
function handleFullscreenChange(): void {
  isFullscreen.value = Boolean(cardRef.value && document.fullscreenElement === cardRef.value)
  void nextTick(() => chart?.resize())
}

/* 配置变化（含流式完成切换）时重建图表 */
watch(
  () => [props.source, props.pending] as const,
  () => {
    renderError.value = ''
    void nextTick(initChart)
  },
  { flush: 'post' }
)

onMounted(() => {
  initChart()
  document.addEventListener('fullscreenchange', handleFullscreenChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  if (copiedTimer) {
    clearTimeout(copiedTimer)
    copiedTimer = undefined
  }
  if (cardRef.value && document.fullscreenElement === cardRef.value) {
    void document.exitFullscreen().catch(() => {})
  }
  disposeChart()
})
</script>

<template>
  <div class="md-echart-render">
    <!-- 流式加载占位：围栏未闭合时展示 -->
    <div v-if="pending" class="md-echart-pending" role="status">
      <span class="md-echart-spinner" aria-hidden="true"></span>
      <span>{{ t('business.chat.echart.generating') }}</span>
    </div>

    <!-- 解析 / 渲染失败降级：保留源码可复制 -->
    <div v-else-if="error" class="md-echart-error">
      <div class="md-echart-error-head">
        <span class="md-echart-error-title">
          <Warning class="md-echart-warning" />
          <span>{{ t('business.chat.echart.renderFailed') }}</span>
        </span>
        <button
          type="button"
          class="md-echart-action md-echart-copy-text"
          :title="copied ? t('business.chat.copySuccess') : t('business.chat.echart.copyConfig')"
          @click="handleCopy"
        >
          <Check v-if="copied" class="md-echart-icon" />
          <CopyDocument v-else class="md-echart-icon" />
          <span>{{ copied ? t('business.chat.copySuccess') : t('business.chat.echart.copyConfig') }}</span>
        </button>
      </div>
      <pre class="md-echart-source">{{ source }}</pre>
    </div>

    <!-- 图表卡片：标题栏操作区 + ECharts 画布 / 源码视图（默认预览） -->
    <div v-else ref="cardRef" class="md-echart-card" :class="{ 'is-fullscreen': isFullscreen }">
      <div class="md-echart-header">
        <span class="md-echart-label">{{ t('business.chat.echart.title') }}</span>
        <div class="md-echart-actions">
          <button
            type="button"
            class="md-echart-action md-echart-toggle"
            :class="{ 'is-source': viewMode === 'source' }"
            :title="viewMode === 'preview' ? t('business.chat.echart.viewSource') : t('business.chat.echart.backPreview')"
            :aria-label="viewMode === 'preview' ? t('business.chat.echart.viewSource') : t('business.chat.echart.backPreview')"
            :aria-pressed="viewMode === 'source'"
            @click="toggleViewMode"
          >
            <View v-if="viewMode === 'source'" class="md-echart-icon" />
            <!-- 代码图标 <>：查看源码 -->
            <svg
              v-else
              class="md-echart-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="8 6 2 12 8 18" />
              <polyline points="16 6 22 12 16 18" />
              <line x1="14" y1="4" x2="10" y2="20" />
            </svg>
          </button>
          <button
            type="button"
            class="md-echart-action"
            :title="copied ? t('business.chat.copySuccess') : t('business.chat.echart.copyConfig')"
            :aria-label="copied ? t('business.chat.copySuccess') : t('business.chat.echart.copyConfig')"
            @click="handleCopy"
          >
            <Check v-if="copied" class="md-echart-icon" />
            <CopyDocument v-else class="md-echart-icon" />
          </button>
          <button
            type="button"
            class="md-echart-action"
            :title="t('business.chat.echart.downloadImage')"
            :aria-label="t('business.chat.echart.downloadImage')"
            @click="handleDownload"
          >
            <Download class="md-echart-icon" />
          </button>
          <button
            type="button"
            class="md-echart-action"
            :title="isFullscreen ? t('business.chat.echart.exitFullscreen') : t('business.chat.echart.fullscreen')"
            :aria-label="isFullscreen ? t('business.chat.echart.exitFullscreen') : t('business.chat.echart.fullscreen')"
            @click="toggleFullscreen"
          >
            <Close v-if="isFullscreen" class="md-echart-icon" />
            <FullScreen v-else class="md-echart-icon" />
          </button>
        </div>
      </div>
      <!-- 画布保留在 DOM 中（v-show），切换源码视图不销毁 ECharts 实例 -->
      <pre v-show="viewMode === 'source'" class="md-echart-source md-echart-source-view">{{ source }}</pre>
      <div v-show="viewMode === 'preview'" ref="chartRef" class="md-echart-canvas"></div>
    </div>
  </div>
</template>

<style scoped>
.md-echart-render {
  margin: 0.8em 0;
}

/* --- 加载占位 --- */
.md-echart-pending {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 160px;
  border: 1px dashed var(--chat-code-border, var(--el-border-color));
  border-radius: 10px;
  background: var(--chat-code-bg, var(--el-fill-color-light));
  color: var(--chat-text-secondary, var(--el-text-color-secondary));
  font-size: var(--chat-font-xs, 12px);
}

.md-echart-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: md-echart-spin 0.8s linear infinite;
}

@keyframes md-echart-spin {
  to {
    transform: rotate(360deg);
  }
}

/* --- 图表卡片 --- */
.md-echart-card {
  overflow: hidden;
  border: 1px solid var(--chat-code-border, var(--el-border-color));
  border-radius: 10px;
  background: var(--chat-code-bg, var(--el-fill-color-light));
}

.md-echart-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 34px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--chat-code-border, var(--el-border-color));
  background: var(--chat-panel-bg, var(--el-fill-color-light));
  color: var(--chat-text-secondary, var(--el-text-color-secondary));
  font-size: var(--chat-font-xs, 12px);
}

.md-echart-label {
  font-weight: 500;
}

.md-echart-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.md-echart-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 24px;
  padding: 0 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--chat-text-secondary, var(--el-text-color-secondary));
  font-size: var(--chat-font-xs, 12px);
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.md-echart-action:hover {
  background: var(--chat-code-bg, var(--el-fill-color-light));
  color: var(--chat-text, var(--el-text-color-primary));
}

.md-echart-action:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}

.md-echart-icon {
  width: 14px;
  height: 14px;
}

.md-echart-toggle {
  margin-right: 2px;
  border: 1px solid var(--chat-code-border, var(--el-border-color));
  background: var(--chat-code-bg, var(--el-fill-color-light));
}

.md-echart-toggle.is-source {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.md-echart-canvas {
  width: 100%;
  height: 400px;
}

/* 全屏态：卡片铺满视口，画布自适应剩余高度 */
.md-echart-card:fullscreen {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  border: none;
  border-radius: 0;
  background: var(--chat-code-bg, var(--el-bg-color));
}

.md-echart-card:fullscreen .md-echart-header {
  flex-shrink: 0;
}

.md-echart-card:fullscreen .md-echart-canvas {
  flex: 1;
  height: auto;
  min-height: 0;
}

/* --- 错误降级 --- */
.md-echart-error {
  overflow: hidden;
  border: 1px solid var(--chat-code-border, var(--el-border-color));
  border-radius: 10px;
  background: var(--chat-code-bg, var(--el-fill-color-light));
}

.md-echart-error-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 34px;
  padding: 4px 8px 4px 12px;
}

.md-echart-error-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--chat-text-secondary, var(--el-text-color-secondary));
  font-size: var(--chat-font-xs, 12px);
}

.md-echart-warning {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--el-color-warning);
}

.md-echart-render .md-echart-source {
  max-height: 220px;
  margin: 0;
  padding: 10px 14px;
  overflow: auto;
  border-top: 1px solid var(--chat-code-border, var(--el-border-color));
  background: transparent;
  color: var(--chat-text-secondary, var(--el-text-color-secondary));
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-all;
}

.md-echart-render .md-echart-source-view {
  max-height: 400px;
}

.md-echart-card:fullscreen .md-echart-source-view {
  flex: 1;
  max-height: none;
  min-height: 0;
}

@media (prefers-reduced-motion: reduce) {
  .md-echart-spinner {
    animation: none;
  }
}
</style>
