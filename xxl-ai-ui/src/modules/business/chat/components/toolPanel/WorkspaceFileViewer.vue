<!--
  工作区文件预览：文本 / Markdown / 图片只读展示，音视频播放；图片点击弹层放大并支持左右切换，二进制与办公文档提供下载入口。
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElImageViewer } from 'element-plus'
import { t } from '@/i18n'
import { fileKindOf } from '@/utils/fileTypes'
import MarkdownView from '../MarkdownView.vue'
import { chatApi } from '../../api'
import type { WorkspaceFileContent, WorkspaceFileEntry } from '../../types'

const props = defineProps<{
  uuid: string
  visitorId: string
  file?: WorkspaceFileEntry
  content?: WorkspaceFileContent
  loading: boolean
  error: string
  /** 非文本预览版本号：定时刷新时递增，触发图片重新加载 */
  version?: number
  /** 同目录图片路径：放大预览内左右切换 */
  imagePaths: string[]
}>()
const emit = defineEmits<{ 'switch-image': [path: string] }>()

/** 当前文件分类 */
const kind = computed(() => (props.file ? fileKindOf(props.file.name) : 'other'))
/** 是否图片 */
const isImage = computed(() => kind.value === 'image')
/** 是否 Markdown */
const isMarkdown = computed(() => kind.value === 'markdown')
/** 是否可只读文本预览 */
const isText = computed(() => kind.value === 'text' || kind.value === 'markdown')
/** 是否音频 / 视频 */
const isAudio = computed(() => kind.value === 'audio')
const isVideo = computed(() => kind.value === 'video')

/** 内联预览地址（图片 / 音视频同一入口，服务端按真实类型返回文件） */
const previewUrl = computed(() => {
  if (!props.file) return ''
  const url = chatApi.workspaceFileUrl(props.uuid, props.visitorId, props.file.path)
  return props.version ? `${url}?v=${props.version}` : url
})

/** 放大预览的图片列表（同目录图片），用于左右切换 */
const imageUrls = computed(() => {
  if (props.imagePaths.length > 0) {
    return props.imagePaths.map((path) => {
      const url = chatApi.workspaceFileUrl(props.uuid, props.visitorId, path)
      return path === props.file?.path && props.version ? `${url}?v=${props.version}` : url
    })
  }
  return previewUrl.value ? [previewUrl.value] : []
})
/** 当前图片在列表中的位置（不在列表中时退回首张） */
const imageIndex = computed(() => {
  const index = props.file ? props.imagePaths.indexOf(props.file.path) : -1
  return index >= 0 ? index : 0
})

/** 音视频解码 / 图片加载失败提示（切换文件后复位） */
const mediaError = ref('')
const imageLoadError = ref('')
/** 图片放大预览弹层可见态 */
const imageViewerVisible = ref(false)
/** 图片列表清空（文件被删除 / 目录切换）时关闭弹层，避免残留已失效图片 */
watch(
  () => imageUrls.value.length,
  (length) => {
    if (length === 0) imageViewerVisible.value = false
  }
)
watch(
  () => props.file?.path,
  () => {
    mediaError.value = ''
    imageLoadError.value = ''
  }
)

/** 打开图片放大预览：点击图片弹出遮罩，支持缩放与旋转 */
function openImageViewer(): void {
  if (previewUrl.value && !imageLoadError.value) {
    imageViewerVisible.value = true
  }
}

/** 弹层内左右切换：同步选中文件，关闭弹层时正文与面包屑保持一致 */
function onImageViewerSwitch(index: number): void {
  const path = props.imagePaths[index]
  if (path) emit('switch-image', path)
}
</script>

<template>
  <div class="file-viewer">
    <div v-if="!file" class="viewer-empty">{{ t('business.chat.toolPanel.selectFile') }}</div>
    <template v-else>
      <div v-if="loading" class="viewer-empty">
        <el-icon class="spin"><Loading /></el-icon>
      </div>
      <div v-else-if="error" class="viewer-empty error">{{ error }}</div>
      <div v-else-if="isImage" class="viewer-image">
        <img
          v-if="!imageLoadError"
          :src="previewUrl"
          :alt="file.name"
          :title="t('business.chat.toolPanel.preview')"
          @error="imageLoadError = t('business.chat.toolPanel.loadFail')"
          @click="openImageViewer"
        />
        <div v-else class="viewer-empty error">{{ imageLoadError }}</div>
      </div>
      <div v-else-if="isVideo" class="viewer-media">
        <video
          v-if="!mediaError"
          :src="previewUrl"
          controls
          playsinline
          preload="metadata"
          @error="mediaError = t('business.chat.toolPanel.mediaLoadFail')"
        ></video>
        <div v-else class="viewer-empty error">{{ mediaError }}</div>
      </div>
      <div v-else-if="isAudio" class="viewer-media">
        <audio
          v-if="!mediaError"
          :src="previewUrl"
          controls
          preload="metadata"
          @error="mediaError = t('business.chat.toolPanel.mediaLoadFail')"
        ></audio>
        <div v-else class="viewer-empty error">{{ mediaError }}</div>
      </div>
      <div v-else-if="isMarkdown && content" class="viewer-markdown">
        <div v-if="content.truncated" class="viewer-banner">{{ t('business.chat.toolPanel.truncated') }}</div>
        <MarkdownView :content="content.content" />
      </div>
      <div v-else-if="isText && content && !content.binary" class="viewer-text">
        <div v-if="content.truncated" class="viewer-banner">{{ t('business.chat.toolPanel.truncated') }}</div>
        <pre>{{ content.content }}</pre>
      </div>
      <div v-else-if="content?.binary" class="viewer-empty">{{ t('business.chat.toolPanel.binary') }}</div>
      <div v-else class="viewer-empty">
        <p>{{ t('business.chat.toolPanel.unsupportedPreview', [kind]) }}</p>
      </div>
    </template>

    <!-- 图片放大预览：独立于内容分支，切换图片 / 加载态变化时不卸载重挂，避免白屏闪烁 -->
    <ElImageViewer
      v-if="imageViewerVisible && imageUrls.length > 0"
      :url-list="imageUrls"
      :initial-index="imageIndex"
      hide-on-click-modal
      teleported
      @switch="onImageViewerSwitch"
      @close="imageViewerVisible = false"
    />
  </div>
</template>

<style scoped>
.file-viewer {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.viewer-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  color: var(--el-text-color-placeholder);
  font-size: 13px;
  text-align: center;
}

.viewer-empty.error {
  color: var(--el-color-danger);
}

.viewer-banner {
  flex-shrink: 0;
  padding: 4px 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 12px;
}

.viewer-image {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 12px;
  overflow: auto;
}

.viewer-image img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  cursor: zoom-in;
}

.viewer-media {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 12px;
  overflow: auto;
}

.viewer-media video {
  max-width: 100%;
  max-height: 100%;
  border-radius: 6px;
  background: #000;
}

.viewer-media audio {
  width: 100%;
  max-width: 520px;
}

.viewer-markdown {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.viewer-text {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.viewer-text pre {
  margin: 0;
  padding: 10px;
  color: var(--el-text-color-regular);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.spin {
  animation: viewer-spin 1s linear infinite;
}

@keyframes viewer-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
