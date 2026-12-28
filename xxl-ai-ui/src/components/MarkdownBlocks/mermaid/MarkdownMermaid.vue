<!--
  MarkdownMermaid（Markdown Mermaid 图表）
  作为 Markdown 自定义块组件渲染 mermaid 代码块：SVG 渲染、亮暗主题自适应、复制源码、下载 SVG 与全屏查看；
  流式未闭合代码块展示加载占位，语法或渲染失败时降级为可复制源码的错误提示。
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, CopyDocument, Download, FullScreen, Close, RefreshRight, View, Warning } from '@element-plus/icons-vue'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'
import { renderMermaidSvg } from './mermaid'
import type { MarkdownBlockProps } from '@/utils/markdownBlocks'

const props = defineProps<MarkdownBlockProps>()

/** 是否处于加载态：流式占位或首次渲染中 */
const loading = ref(false)
/** 渲染失败信息：有值时走错误降级块 */
const error = ref('')
/** 净化后的 SVG 内容 */
const svg = ref('')

/** 组件根节点：加载态下也可用于判断所属主题 */
const rootRef = ref<HTMLElement | null>(null)
/** 图表卡片容器：下载与全屏切换的根节点 */
const cardRef = ref<HTMLElement | null>(null)
/** SVG 画布容器：主题监听挂载点 */
const canvasRef = ref<HTMLElement | null>(null)

/** 当前 SVG 对应的主题：主题变化时重新渲染 */
let currentDark = false
/** 渲染令牌：源码/主题/流式态变化时丢弃过期渲染结果 */
let renderToken = 0
/** 主题监听：祖先节点 class 变化时重新渲染 */
let themeObserver: MutationObserver | null = null

/** 是否展示加载占位 */
const showPending = computed(() => props.pending || loading.value)

/** 展示模式：默认预览，可切换查看源码 */
const viewMode = ref<'preview' | 'source'>('preview')

/** 切换预览 / 源码模式 */
function toggleViewMode(): void {
  viewMode.value = viewMode.value === 'preview' ? 'source' : 'preview'
}

/** 是否已复制源码 */
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

/** 是否处于全屏态 */
const isFullscreen = ref(false)

/* 判断容器当前是否处于暗色主题（与对话区主题令牌保持一致） */
function isDarkContainer(element: HTMLElement | null): boolean {
  if (element?.closest('.theme-dark')) {
    return true
  }
  return document.documentElement.classList.contains('dark')
}

/* 清理主题监听 */
function disconnectTheme(): void {
  themeObserver?.disconnect()
  themeObserver = null
}

/* 监听容器祖先节点 class 变化：切换亮/暗主题时重新渲染 SVG */
function observeTheme(): void {
  disconnectTheme()
  const element = canvasRef.value
  if (!element) {
    return
  }
  const observer = new MutationObserver(() => {
    if (props.pending || loading.value || error.value) {
      return
    }
    if (isDarkContainer(canvasRef.value ?? rootRef.value) !== currentDark) {
      void renderDiagram()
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

/** 渲染 Mermaid：流式未闭合展示加载态，失败降级为可复制源码 */
async function renderDiagram(): Promise<void> {
  const token = ++renderToken
  disconnectTheme()
  error.value = ''
  if (props.pending) {
    loading.value = true
    svg.value = ''
    return
  }
  const source = (props.source ?? '').trim()
  if (!source) {
    loading.value = false
    svg.value = ''
    error.value = t('business.chat.mermaid.emptyConfig')
    return
  }
  loading.value = true
  const dark = isDarkContainer(canvasRef.value ?? rootRef.value)
  try {
    const result = await renderMermaidSvg(source, dark)
    /* 过期渲染直接丢弃：期间源码或主题可能已变化 */
    if (token !== renderToken) {
      return
    }
    svg.value = result
    currentDark = dark
  } catch (renderError) {
    if (token !== renderToken) {
      return
    }
    svg.value = ''
    error.value =
      renderError instanceof Error ? renderError.message : t('business.chat.mermaid.renderFailed')
  } finally {
    if (token === renderToken) {
      loading.value = false
      await nextTick()
      if (token === renderToken) {
        observeTheme()
      }
    }
  }
}

/** 复制代码块源码：按钮短暂切换为已复制态 */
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

/** 下载 SVG 文件 */
function handleDownload(): void {
  if (!svg.value) {
    return
  }
  try {
    const blob = new Blob([svg.value], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `mermaid-${Date.now()}.svg`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 0)
  } catch {
    modal.msgError(t('business.chat.mermaid.downloadFailed'))
  }
}

/** 切换全屏：仅渲染卡片子树 */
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
    modal.msgError(t('business.chat.mermaid.fullscreenFailed'))
  }
}

/** 全屏状态变化：更新按钮图标 */
function handleFullscreenChange(): void {
  isFullscreen.value = Boolean(cardRef.value && document.fullscreenElement === cardRef.value)
}

/* 配置变化（含流式完成切换）时重新渲染 */
watch(
  () => [props.source, props.pending] as const,
  () => {
    void renderDiagram()
  },
  { flush: 'post' }
)

/* 切回预览模式后重新挂载主题监听（源码模式无画布节点） */
watch(viewMode, (mode) => {
  if (mode === 'preview') {
    void nextTick(observeTheme)
  }
})

onMounted(() => {
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  void renderDiagram()
})

onBeforeUnmount(() => {
  renderToken++
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  disconnectTheme()
  if (copiedTimer) {
    clearTimeout(copiedTimer)
    copiedTimer = undefined
  }
  if (cardRef.value && document.fullscreenElement === cardRef.value) {
    void document.exitFullscreen().catch(() => {})
  }
})
</script>

<template>
  <div ref="rootRef" class="md-mermaid-render">
    <!-- 流式加载 / 渲染中占位 -->
    <div v-if="showPending" class="md-mermaid-pending" role="status">
      <span class="md-mermaid-spinner" aria-hidden="true"></span>
      <span>{{ t('business.chat.mermaid.generating') }}</span>
    </div>

    <!-- 语法 / 渲染失败降级：保留源码可复制 -->
    <div v-else-if="error" class="md-mermaid-error">
      <div class="md-mermaid-error-head">
        <span class="md-mermaid-error-title">
          <Warning class="md-mermaid-warning" />
          <span>{{ t('business.chat.mermaid.renderFailed') }}</span>
        </span>
        <div class="md-mermaid-error-actions">
          <button
            type="button"
            class="md-mermaid-action md-mermaid-copy-text"
            :title="t('business.chat.mermaid.retry')"
            @click="renderDiagram"
          >
            <RefreshRight class="md-mermaid-icon" />
            <span>{{ t('business.chat.mermaid.retry') }}</span>
          </button>
          <button
            type="button"
            class="md-mermaid-action md-mermaid-copy-text"
            :title="copied ? t('business.chat.copySuccess') : t('business.chat.mermaid.copySource')"
            @click="handleCopy"
          >
            <Check v-if="copied" class="md-mermaid-icon" />
            <CopyDocument v-else class="md-mermaid-icon" />
            <span>{{ copied ? t('business.chat.copySuccess') : t('business.chat.mermaid.copySource') }}</span>
          </button>
        </div>
      </div>
      <pre class="md-mermaid-source">{{ source }}</pre>
    </div>

    <!-- 图表卡片：标题栏操作区 + SVG 画布 / 源码视图（默认预览） -->
    <div v-else ref="cardRef" class="md-mermaid-card" :class="{ 'is-fullscreen': isFullscreen }">
      <div class="md-mermaid-header">
        <span class="md-mermaid-label">{{ t('business.chat.mermaid.title') }}</span>
        <div class="md-mermaid-actions">
          <button
            type="button"
            class="md-mermaid-action md-mermaid-toggle"
            :class="{ 'is-source': viewMode === 'source' }"
            :title="viewMode === 'preview' ? t('business.chat.mermaid.viewSource') : t('business.chat.mermaid.backPreview')"
            :aria-label="viewMode === 'preview' ? t('business.chat.mermaid.viewSource') : t('business.chat.mermaid.backPreview')"
            :aria-pressed="viewMode === 'source'"
            @click="toggleViewMode"
          >
            <View v-if="viewMode === 'source'" class="md-mermaid-icon" />
            <!-- 代码图标 <>：查看源码 -->
            <svg
              v-else
              class="md-mermaid-icon"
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
            class="md-mermaid-action"
            :title="copied ? t('business.chat.copySuccess') : t('business.chat.mermaid.copySource')"
            :aria-label="copied ? t('business.chat.copySuccess') : t('business.chat.mermaid.copySource')"
            @click="handleCopy"
          >
            <Check v-if="copied" class="md-mermaid-icon" />
            <CopyDocument v-else class="md-mermaid-icon" />
          </button>
          <button
            type="button"
            class="md-mermaid-action"
            :title="t('business.chat.mermaid.downloadSvg')"
            :aria-label="t('business.chat.mermaid.downloadSvg')"
            @click="handleDownload"
          >
            <Download class="md-mermaid-icon" />
          </button>
          <button
            type="button"
            class="md-mermaid-action"
            :title="isFullscreen ? t('business.chat.mermaid.exitFullscreen') : t('business.chat.mermaid.fullscreen')"
            :aria-label="isFullscreen ? t('business.chat.mermaid.exitFullscreen') : t('business.chat.mermaid.fullscreen')"
            @click="toggleFullscreen"
          >
            <Close v-if="isFullscreen" class="md-mermaid-icon" />
            <FullScreen v-else class="md-mermaid-icon" />
          </button>
        </div>
      </div>
      <pre v-if="viewMode === 'source'" class="md-mermaid-source md-mermaid-source-view">{{ source }}</pre>
      <div v-else ref="canvasRef" class="md-mermaid-canvas" v-html="svg"></div>
    </div>
  </div>
</template>

<style scoped>
.md-mermaid-render {
  margin: 0.8em 0;
}

/* --- 加载占位 --- */
.md-mermaid-pending {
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

.md-mermaid-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: md-mermaid-spin 0.8s linear infinite;
}

@keyframes md-mermaid-spin {
  to {
    transform: rotate(360deg);
  }
}

/* --- 图表卡片 --- */
.md-mermaid-card {
  overflow: hidden;
  border: 1px solid var(--chat-code-border, var(--el-border-color));
  border-radius: 10px;
  background: var(--chat-code-bg, var(--el-fill-color-light));
}

.md-mermaid-header {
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

.md-mermaid-label {
  font-weight: 500;
}

.md-mermaid-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.md-mermaid-action {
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

.md-mermaid-action:hover {
  background: var(--chat-code-bg, var(--el-fill-color-light));
  color: var(--chat-text, var(--el-text-color-primary));
}

.md-mermaid-action:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}

.md-mermaid-icon {
  width: 14px;
  height: 14px;
}

.md-mermaid-toggle {
  margin-right: 2px;
  border: 1px solid var(--chat-code-border, var(--el-border-color));
  background: var(--chat-code-bg, var(--el-fill-color-light));
}

.md-mermaid-toggle.is-source {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}

.md-mermaid-canvas {
  display: flex;
  justify-content: center;
  padding: 16px;
  overflow: auto;
}

.md-mermaid-canvas :deep(svg) {
  display: block;
  max-width: 100%;
  height: auto;
}

/* 全屏态：卡片铺满视口，画布自适应剩余高度并居中展示 */
.md-mermaid-card:fullscreen {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  border: none;
  border-radius: 0;
  background: var(--chat-code-bg, var(--el-bg-color));
}

.md-mermaid-card:fullscreen .md-mermaid-header {
  flex-shrink: 0;
}

.md-mermaid-card:fullscreen .md-mermaid-canvas {
  flex: 1;
  align-items: center;
  min-height: 0;
}

/* --- 错误降级 --- */
.md-mermaid-error {
  overflow: hidden;
  border: 1px solid var(--chat-code-border, var(--el-border-color));
  border-radius: 10px;
  background: var(--chat-code-bg, var(--el-fill-color-light));
}

.md-mermaid-error-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 34px;
  padding: 4px 8px 4px 12px;
}

.md-mermaid-error-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--chat-text-secondary, var(--el-text-color-secondary));
  font-size: var(--chat-font-xs, 12px);
}

.md-mermaid-error-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.md-mermaid-warning {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--el-color-warning);
}

.md-mermaid-render .md-mermaid-source {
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

.md-mermaid-render .md-mermaid-source-view {
  max-height: 360px;
}

.md-mermaid-card:fullscreen .md-mermaid-source-view {
  flex: 1;
  max-height: none;
  min-height: 0;
}

@media (prefers-reduced-motion: reduce) {
  .md-mermaid-spinner {
    animation: none;
  }
}
</style>
