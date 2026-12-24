<!--
  MarkdownView（Markdown 渲染）
  统一渲染助手回复 / 记忆内容 / 会话明细：净化防 XSS，代码高亮 + 复制/换行/展开、公式、表格与远程图片/音视频；
  公开会话页与管理端会话明细共用。
-->
<template>
  <div class="markdown-view">
    <div
      ref="root"
      class="markdown-content"
      v-html="html"
      @click="handleClick"
      @error.capture="handleMediaError"
    ></div>
    <!-- 图片放大预览：点击遮罩关闭 -->
    <ElImageViewer
      v-if="preview"
      :url-list="preview.urls"
      :initial-index="preview.index"
      hide-on-click-modal
      teleported
      @close="preview = null"
    />
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { ElImageViewer } from 'element-plus'
import { renderMarkdown } from '@/utils/markdown'
import { onCodeBlockClick, restoreCodeBlockState } from '@/utils/codeBlock'
import { computed, createVNode, onBeforeUnmount, onBeforeUpdate, onMounted, ref, render as renderVNode, watch } from 'vue'
import type { VNode } from 'vue'
import type Hls from 'hls.js'
import MarkdownEChart from './MarkdownEChart.vue'

const props = defineProps<{ content: string; fileLinkBase?: string }>()

/** 渲染结果（按内容缓存，流式刷新不重复解析）；fileLinkBase 存在时把固定前缀地址转换为挂载地址 */
const html = computed(() => renderMarkdown(props.content, { fileLinkBase: props.fileLinkBase }))

/** 渲染容器：HLS 挂载与错误兜底的根节点 */
const root = ref<HTMLElement | null>(null)

/** HLS 播放器实例：元素 → 实例（v-html 重建后按连接状态回收） */
const hlsPlayers = new Map<HTMLVideoElement, Hls>()
/** 正在异步加载 hls.js 的元素，避免重复初始化 */
const hlsPending = new Set<HTMLVideoElement>()
/** ECharts 挂载结果：占位元素 → 组件 vnode（v-html 重建后按连接状态回收） */
const echartMounts = new Map<HTMLElement, VNode>()

/** 图片预览态：urls 为当前容器内全部图片，index 为点击项 */
const preview = ref<{ urls: string[]; index: number } | null>(null)

/** 打开图片预览：收集容器内全部图片以支持左右切换 */
function openPreview(image: HTMLImageElement) {
  const images = Array.from(root.value?.querySelectorAll<HTMLImageElement>('img.md-image') ?? [])
  const urls = images.map((item) => item.src)
  preview.value = { urls, index: Math.max(0, images.indexOf(image)) }
}

/** 内容点击委托：代码块按钮 → 复制/换行/展开；图片 → 放大预览 */
function handleClick(event: MouseEvent) {
  if (onCodeBlockClick(event)) return
  const target = event.target
  if (target instanceof HTMLImageElement && target.classList.contains('md-image')) {
    openPreview(target)
  }
}

/** 更新前的代码块滚动位置（流式刷新后恢复，避免打断阅读） */
let codeScroll: Array<{ top: number; left: number }> = []

/** 更新前记录代码块滚动位置 */
onBeforeUpdate(() => {
  const blocks = root.value?.querySelectorAll<HTMLElement>('.code-block pre')
  codeScroll = blocks ? Array.from(blocks).map((el) => ({ top: el.scrollTop, left: el.scrollLeft })) : []
})

/** 恢复代码块滚动位置与交互态（v-html 重建 DOM 后调用） */
function restoreCodeBlock() {
  const container = root.value
  if (!container) return
  const blocks = container.querySelectorAll<HTMLElement>('.code-block pre')
  if (blocks.length === codeScroll.length) {
    blocks.forEach((el, index) => {
      el.scrollTop = codeScroll[index].top
      el.scrollLeft = codeScroll[index].left
    })
  }
  restoreCodeBlockState(container)
}


/** 构造媒体兜底入口：加载失败 / 格式不支持时保留原地址可点击打开 */
function createMediaFallback(src: string, label: string): HTMLElement {
  const fallback = document.createElement('span')
  fallback.className = 'md-media-fallback'
  const link = document.createElement('a')
  link.className = 'md-media-link'
  link.href = src
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = label || src
  const hint = document.createElement('span')
  hint.className = 'md-media-hint'
  hint.textContent = t('business.chat.mediaLoadFailed')
  fallback.append(link, hint)
  return fallback
}

/** 媒体加载失败：图片替换为文字占位，音视频降级为打开链接，避免破图 / 黑屏 */
function handleMediaError(event: Event) {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  if (target instanceof HTMLImageElement && target.classList.contains('md-image')) {
    const fallback = document.createElement('span')
    fallback.className = 'md-image-fallback'
    fallback.textContent = target.alt || t('business.chat.imageLoadFailed')
    target.replaceWith(fallback)
    return
  }
  if (target instanceof HTMLVideoElement || target instanceof HTMLAudioElement) {
    const src = target.dataset.src || target.currentSrc || target.src
    if (!src) return
    /* HLS 实例随元素一起销毁，避免残留定时器与网络请求 */
    if (target instanceof HTMLVideoElement) {
      const instance = hlsPlayers.get(target)
      if (instance) {
        instance.destroy()
        hlsPlayers.delete(target)
      }
    }
    target.replaceWith(createMediaFallback(src, target.getAttribute('aria-label') ?? ''))
  }
}

/** 挂载 HLS：Safari 走原生，其余浏览器动态加载 hls.js；失败降级为链接 */
async function hydrateHls(): Promise<void> {
  const container = root.value
  if (!container) return
  /* 回收已被 v-html 替换掉的播放器实例 */
  hlsPlayers.forEach((instance, video) => {
    if (!video.isConnected) {
      instance.destroy()
      hlsPlayers.delete(video)
    }
  })
  const videos = Array.from(container.querySelectorAll<HTMLVideoElement>('video.md-hls'))
  for (const video of videos) {
    if (hlsPlayers.has(video) || hlsPending.has(video)) continue
    const src = video.dataset.src
    if (!src) continue
    /* Safari / iOS 原生支持 HLS，直接交给 video 元素 */
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src
      continue
    }
    hlsPending.add(video)
    try {
      const { default: HlsPlayer } = await import('hls.js')
      /* 异步加载期间元素可能已被新一轮渲染替换 */
      if (!video.isConnected) continue
      if (!HlsPlayer.isSupported()) {
        video.replaceWith(createMediaFallback(src, video.getAttribute('aria-label') ?? ''))
        continue
      }
      const instance = new HlsPlayer()
      instance.loadSource(src)
      instance.attachMedia(video)
      instance.on(HlsPlayer.Events.ERROR, (_event, data) => {
        if (!data.fatal) return
        instance.destroy()
        hlsPlayers.delete(video)
        if (video.isConnected) {
          video.replaceWith(createMediaFallback(src, video.getAttribute('aria-label') ?? ''))
        }
      })
      hlsPlayers.set(video, instance)
    } catch {
      /* hls.js 加载失败：保留可点击链接 */
      if (video.isConnected) {
        video.replaceWith(createMediaFallback(src, video.getAttribute('aria-label') ?? ''))
      }
    } finally {
      hlsPending.delete(video)
    }
  }
}

/** 挂载 ECharts：v-html 生成的占位容器按 data 属性挂载图表组件，回收已被替换的旧实例 */
function hydrateECharts(): void {
  const container = root.value
  if (!container) return
  /* 回收已被 v-html 替换掉的图表组件实例：触发其 onBeforeUnmount 以销毁 ECharts 与监听 */
  echartMounts.forEach((vnode, element) => {
    if (!element.isConnected || !container.contains(element)) {
      renderVNode(null, element)
      echartMounts.delete(element)
    }
  })
  container.querySelectorAll<HTMLElement>('.md-echart').forEach((element) => {
    if (echartMounts.has(element)) return
    const pending = element.dataset.echartsPending === 'true'
    const code = element.dataset.echartsCode ?? ''
    const vnode = createVNode(MarkdownEChart, { code, pending })
    renderVNode(vnode, element)
    echartMounts.set(element, vnode)
  })
}

/* 内容更新后（含流式）恢复代码块交互态与滚动位置，并重新挂载 HLS 与 ECharts：flush post 确保 DOM 已替换完成 */
watch(html, () => {
  restoreCodeBlock()
  void hydrateHls()
  hydrateECharts()
}, { flush: 'post' })
onMounted(() => {
  void hydrateHls()
  hydrateECharts()
})
onBeforeUnmount(() => {
  hlsPlayers.forEach((instance) => instance.destroy())
  hlsPlayers.clear()
  echartMounts.forEach((vnode, element) => renderVNode(null, element))
  echartMounts.clear()
})
</script>

<style scoped>
/* --- 正文排版：统一字号、行高与段间距，提升长文可读性 --- */
.markdown-view {
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
  /* 与 Desk 正文一致：系统字体优先，避免中英文混排时字号观感差异 */
  font-family:
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    'PingFang SC',
    'Hiragino Sans GB',
    'Microsoft YaHei',
    sans-serif;
  font-size: var(--chat-font-base);
  line-height: 1.75;
  color: var(--chat-text);
}

.markdown-view :deep(p) {
  margin: 0.5em 0;
}

/* --- 标题：逐级递减字号，段前留白大于段后 --- */
.markdown-view :deep(h1),
.markdown-view :deep(h2),
.markdown-view :deep(h3),
.markdown-view :deep(h4),
.markdown-view :deep(h5),
.markdown-view :deep(h6) {
  margin: 1em 0 0.5em;
  font-weight: 600;
  line-height: 1.4;
  color: var(--chat-text);
}

.markdown-view :deep(h1) {
  font-size: 1.5em;
}

.markdown-view :deep(h2) {
  font-size: 1.32em;
}

.markdown-view :deep(h3) {
  font-size: 1.18em;
}

.markdown-view :deep(h4) {
  font-size: 1.06em;
}

.markdown-view :deep(h5),
.markdown-view :deep(h6) {
  font-size: 1em;
  color: var(--chat-text-secondary);
}

/* --- 列表：分层符号 + 嵌套缩进，便于分辨结构 --- */
.markdown-view :deep(ul),
.markdown-view :deep(ol) {
  padding-left: 1.4em;
  margin: 0.5em 0;
}

.markdown-view :deep(ul) {
  list-style: disc;
}

.markdown-view :deep(ul ul) {
  list-style: circle;
}

.markdown-view :deep(ul ul ul) {
  list-style: square;
}

.markdown-view :deep(ol ol) {
  list-style: lower-alpha;
}

.markdown-view :deep(li) {
  margin: 0.25em 0;
}

.markdown-view :deep(li > p) {
  margin: 0.25em 0;
}

.markdown-view :deep(li > pre),
.markdown-view :deep(li > blockquote) {
  margin: 0.5em 0;
}

/* --- 引用：左侧强调线 + 浅底，与正文区分 --- */
.markdown-view :deep(blockquote) {
  margin: 0.8em 0;
  padding: 0.3em 1em;
  border-left: 3px solid var(--chat-border-strong);
  border-radius: 0 10px 10px 0;
  background: var(--chat-panel-bg);
  color: var(--chat-text-secondary);
}

.markdown-view :deep(blockquote > :first-child) {
  margin-top: 0.2em;
}

.markdown-view :deep(blockquote > :last-child) {
  margin-bottom: 0.2em;
}

/* --- 链接：内链沿用主色，外链补角标提示新窗口打开 --- */
.markdown-view :deep(a) {
  color: var(--el-color-primary);
  text-decoration: none;
}

.markdown-view :deep(a:hover) {
  text-decoration: underline;
}

.markdown-view :deep(a.md-link-external::after) {
  content: '↗';
  margin-left: 2px;
  font-size: 0.8em;
  color: var(--chat-text-tertiary);
}

/* --- 行内代码 --- */
.markdown-view :deep(code) {
  padding: 0.16em 0.42em;
  border-radius: 6px;
  background-color: var(--chat-code-inline-bg);
  font-size: 0.88em;
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
}

/* --- 代码块：语言标签 + 复制按钮头部 + 高亮正文 --- */
.markdown-view :deep(.code-block) {
  margin: 0.8em 0;
  border: 1px solid var(--chat-code-border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--chat-code-bg);
}

.markdown-view :deep(.code-header) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 34px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--chat-code-border);
  background: var(--chat-panel-bg);
}

.markdown-view :deep(.code-lang) {
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
  text-transform: lowercase;
}

/* 头部操作区：换行 / 展开 / 复制并排 */
.markdown-view :deep(.code-actions) {
  display: flex;
  align-items: center;
  gap: 4px;
}

.markdown-view :deep(.code-copy),
.markdown-view :deep(.code-expand),
.markdown-view :deep(.code-wrap) {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  font-size: var(--chat-font-xs);
  color: var(--chat-text-secondary);
  cursor: pointer;
  user-select: none;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.markdown-view :deep(.code-copy:hover),
.markdown-view :deep(.code-expand:hover),
.markdown-view :deep(.code-wrap:hover) {
  background: var(--chat-panel-bg);
  color: var(--chat-text);
}

/* 复制成功：按钮文案与图标转为成功色 */
.markdown-view :deep(.code-copy.copied) {
  color: var(--el-color-success);
}

.markdown-view :deep(pre) {
  margin: 0;
  padding: 12px 16px;
  overflow: auto;
  background: transparent;
  color: var(--chat-text);
  white-space: pre;
  word-break: normal;
  line-height: 1.65;
  tab-size: 2;
  /* 超长代码块默认限高，由头部「展开」按钮切换 */
  max-height: 480px;
}

/* 展开后解除限高，按内容完整展示 */
.markdown-view :deep(.code-block.is-expanded pre) {
  max-height: none;
}

/* 自动换行：长单行内容按容器宽度折行 */
.markdown-view :deep(.code-block.is-wrapped pre) {
  white-space: pre-wrap;
  word-break: break-word;
}

.markdown-view :deep(pre code) {
  padding: 0;
  border-radius: 0;
  background-color: transparent;
  color: inherit;
  font-size: var(--chat-font-sm);
}

/* --- 表格：外层横向滚动，宽表不撑破会话区 --- */
.markdown-view :deep(.md-table-wrap) {
  margin: 0.8em 0;
  overflow-x: auto;
  border: 1px solid var(--chat-border);
  border-radius: 10px;
}

.markdown-view :deep(table) {
  width: max-content;
  min-width: 100%;
  margin: 0;
  border-collapse: collapse;
  /* 与 Desk 对齐：表格使用次级字号，避免表格内容看起来比正文更大 */
  font-size: var(--chat-font-sm);
  line-height: 1.65;
}

.markdown-view :deep(th),
.markdown-view :deep(td) {
  padding: 6px 10px;
  border: 1px solid var(--chat-border);
  text-align: start;
  /* 显式继承，避免表格内行内代码/加粗等造成字号与字体漂移 */
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  vertical-align: top;
}

.markdown-view :deep(th) {
  background-color: var(--chat-panel-bg);
  font-weight: 600;
  white-space: nowrap;
}

/* 表格内行内代码与单元格同字号，避免同一行内字体大小不一致 */
.markdown-view :deep(th code),
.markdown-view :deep(td code) {
  font-size: inherit;
}

.markdown-view :deep(tbody tr:nth-child(even)) {
  background-color: color-mix(in srgb, var(--chat-panel-bg) 55%, transparent);
}

.markdown-view :deep(hr) {
  margin: 1.1em 0;
  border: none;
  border-top: 1px solid var(--chat-border);
}

/* --- 公式：块级公式可横向滚动，避免宽公式溢出 --- */
.markdown-view :deep(.katex) {
  font-size: 1.05em;
}

.markdown-view :deep(.katex-display) {
  margin: 8px 0;
  padding: 2px 0;
  overflow-x: auto;
  overflow-y: hidden;
}

/* --- 图片 / 音视频：自适应容器，媒体可点击播放 --- */
.markdown-view :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 4px;
  vertical-align: middle;
}

.markdown-view :deep(.md-image) {
  max-height: 420px;
  object-fit: contain;
  cursor: zoom-in;
}

.markdown-view :deep(.md-image-fallback) {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border: 1px dashed var(--chat-border-strong);
  border-radius: 6px;
  color: var(--chat-text-tertiary);
  font-size: var(--chat-font-xs);
}

.markdown-view :deep(video),
.markdown-view :deep(.md-video) {
  display: block;
  max-width: 100%;
  max-height: 480px;
  margin: 8px 0;
  border-radius: 6px;
  background: #000;
}

.markdown-view :deep(audio),
.markdown-view :deep(.md-audio) {
  display: block;
  width: min(520px, 100%);
  max-width: 100%;
  margin: 8px 0;
  border-radius: 6px;
}

/* 平台播放页内嵌（B 站 / YouTube）：16:9 自适应，限制最大宽度 */
.markdown-view :deep(.md-embed) {
  display: block;
  max-width: 720px;
  margin: 8px 0;
}

.markdown-view :deep(.md-iframe) {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
  border-radius: 6px;
  background: #000;
}

/* 媒体兜底入口：格式不支持 / 加载失败时保留可点击链接 */
.markdown-view :deep(.md-media-fallback) {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 2px 0;
}

.markdown-view :deep(.md-media-link) {
  color: var(--el-color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.markdown-view :deep(.md-media-hint) {
  font-size: var(--chat-font-xs);
  color: var(--chat-text-tertiary);
}

/* 工作区文件卡片：对齐 Desk 文件卡片（圆角 6 / 行高 22 / 徽标 4） */
.markdown-view :deep(.md-file-card) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 320px;
  margin: 0;
  padding: 3px 7px 3px 3px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  /* 与 Desk 的 segment-bg 一致：品牌色 12% 混入内容底色 */
  background: color-mix(in srgb, var(--el-color-primary) 12%, var(--el-bg-color));
  color: var(--el-text-color-secondary);
  font-size: var(--el-font-size-extra-small);
  line-height: 22px;
  text-decoration: none;
  cursor: default;
  vertical-align: middle;
}

.markdown-view :deep(.md-file-badge) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 22px;
  height: 22px;
  padding: 0 3px;
  border-radius: 4px;
  background: var(--el-bg-color);
  color: var(--el-text-color-secondary);
  font-size: 10px;
  font-weight: 600;
}

.markdown-view :deep(.md-file-name) {
  min-width: 0;
  overflow: hidden;
  color: var(--el-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 操作为文字链接：颜色更深 + 下划线，整卡不可点击 */
.markdown-view :deep(.md-file-action) {
  flex-shrink: 0;
  color: var(--el-text-color-regular);
  font-size: 11px;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}

.markdown-view :deep(.md-file-action:hover) {
  color: var(--el-color-primary);
}

/* 任务列表复选框与文字对齐 */
.markdown-view :deep(li > input[type='checkbox']) {
  margin: 0 6px 0 -18px;
  vertical-align: middle;
  accent-color: var(--el-color-primary);
}
</style>
