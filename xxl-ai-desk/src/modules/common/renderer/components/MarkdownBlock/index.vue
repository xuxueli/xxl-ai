<!--
  MarkdownBlock（Markdown 渲染块）
  统一渲染助手回复 / 文件预览 / 技能详情：带结果缓存，并承载代码复制/换行/展开、图片预览与链接外开。
-->
<script setup lang="ts">
import { computed, onBeforeUpdate, onMounted, onUpdated, ref } from 'vue'
import { ElMessage } from 'element-plus'
import ImageViewer from '@modules/common/renderer/components/ImageViewer/index.vue'
import { api } from '@modules/common/renderer/api'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { renderMarkdown } from '@modules/common/renderer/components/MarkdownBlock/useMarkdown'
import { onCodeBlockClick, restoreCodeBlockState } from '@modules/common/renderer/components/MarkdownBlock/useCodeBlock'
import { onContentLinkClick } from '@modules/common/renderer/composables/useContentLink'
import { t } from '@modules/common/renderer/i18n'
import { renderMermaidBlocks } from '@modules/common/renderer/components/MarkdownBlock/useMermaid'

const props = defineProps<{
  /* Markdown 原文 */
  content: string
  /* 相对图片路径的基准目录（项目根目录 / 文件所在目录 / 技能目录） */
  baseDir?: string
}>()

/* 外层容器同时承载调用方传入的类名（class/style 手动词合并，避免多根节点丢失属性） */
defineOptions({ inheritAttrs: false })

/* 渲染结果（按内容缓存，内容未变化不重复解析） */
const html = computed(() => renderMarkdown(props.content, props.baseDir))

/* 渲染容器（事件委托与状态恢复的根节点） */
const root = ref<HTMLElement | null>(null)

/* 图片预览态：urls 为当前容器内全部图片，index 为点击项 */
const preview = ref<{ urls: string[]; index: number } | null>(null)

/* 更新前的代码块滚动位置（流式刷新后恢复，避免打断阅读） */
let codeScroll: Array<{ top: number; left: number }> = []

/* 更新前记录代码块滚动位置 */
onBeforeUpdate(() => {
  const blocks = root.value?.querySelectorAll<HTMLElement>('.code-block pre')
  codeScroll = blocks ? Array.from(blocks).map((el) => ({ top: el.scrollTop, left: el.scrollLeft })) : []
})

/* 更新后恢复滚动位置与复制按钮态 */
onUpdated(() => {
  const blocks = root.value?.querySelectorAll<HTMLElement>('.code-block pre')
  if (blocks && codeScroll.length === blocks.length) {
    blocks.forEach((el, index) => {
      el.scrollTop = codeScroll[index].top
      el.scrollLeft = codeScroll[index].left
    })
  }
  if (root.value) {
    restoreCodeBlockState(root.value)
    void renderMermaidBlocks(root.value)
  }
})

/* 首次渲染完成后把 mermaid 代码块替换为图表 */
onMounted(() => {
  if (root.value) {
    void renderMermaidBlocks(root.value)
  }
})

/* 打开图片预览：收集容器内全部图片以支持切换 */
function openPreview(image: HTMLImageElement): void {
  const images = Array.from(root.value?.querySelectorAll<HTMLImageElement>('img.md-image') ?? [])
  const urls = images.map((item) => item.src)
  preview.value = { urls, index: Math.max(0, images.indexOf(image)) }
}

/* 预览工作区文件：交给系统默认应用打开 */
async function previewFileCard(path: string): Promise<void> {
  if (!path) {
    return
  }
  try {
    await api.shell.openPath(path)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 下载工作区文件卡片：数据属性由 Markdown 规则写入，路径已解析为绝对路径 */
async function downloadFileCard(card: HTMLElement): Promise<void> {
  const path = card.dataset.filePath ?? ''
  if (!path) {
    return
  }
  try {
    await api.shell.saveFile(path, card.dataset.fileName)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/*
 * 内容点击委托：卡片操作（预览 / 下载）→ 链接 → 代码块 → 图片预览。
 * 均返回是否已消费点击，避免同一事件重复处理。
 */
function handleClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const action = target?.closest?.('[data-file-action]') as HTMLElement | null
  if (action) {
    event.preventDefault()
    event.stopPropagation()
    const card = action.closest('.md-file-card') as HTMLElement | null
    if (!card) {
      return
    }
    if (action.dataset.fileAction === 'preview') {
      void previewFileCard(card.dataset.filePath ?? '')
    } else {
      void downloadFileCard(card)
    }
    return
  }
  if (onContentLinkClick(event)) {
    return
  }
  if (onCodeBlockClick(event)) {
    return
  }
  if (target instanceof HTMLImageElement && target.classList.contains('md-image')) {
    openPreview(target)
  }
}

/* 图片加载失败：替换为文字占位，避免流式长文出现破图空白 */
function handleImageError(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLImageElement) || !target.classList.contains('md-image')) {
    return
  }
  const fallback = document.createElement('span')
  fallback.className = 'md-image-fallback'
  fallback.textContent = target.alt || t('common.imageLoadFailed')
  target.replaceWith(fallback)
}
</script>

<template>
  <div class="markdown-body" v-bind="$attrs">
    <div
      ref="root"
      class="markdown-body-content"
      v-html="html"
      @click="handleClick"
      @error.capture="handleImageError"
    ></div>
    <!-- 图片放大预览：点击遮罩关闭 -->
    <ImageViewer
      v-if="preview"
      :url-list="preview.urls"
      :initial-index="preview.index"
      @close="preview = null"
    />
  </div>
</template>
