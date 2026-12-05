<!--
  工作区文件预览：文本 / Markdown / 图片只读展示，二进制与办公文档提供下载入口。
-->
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import {
  fileKindOf,
  isAudioName,
  isImageName,
  isMarkdownName,
  isTextName,
  isVideoName
} from '@/utils/fileTypes'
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
}>()

/** 当前文件分类 */
const kind = computed(() => (props.file ? fileKindOf(props.file.name) : 'other'))
/** 是否图片 */
const isImage = computed(() => (props.file ? isImageName(props.file.name) : false))
/** 是否 Markdown */
const isMarkdown = computed(() => (props.file ? isMarkdownName(props.file.name) : false))
/** 是否可只读文本预览 */
const isText = computed(() => (props.file ? isTextName(props.file.name) : false))
/** 是否音频 / 视频 */
const isAudio = computed(() => (props.file ? isAudioName(props.file.name) : false))
const isVideo = computed(() => (props.file ? isVideoName(props.file.name) : false))

/** 图片内联预览地址 */
const previewUrl = computed(() => {
  if (!props.file) return ''
  const url = chatApi.previewWorkspaceFileUrl(props.uuid, props.visitorId, props.file.path)
  return props.version ? `${url}&_v=${props.version}` : url
})

/** 音视频播放地址（服务端支持 Range） */
const mediaUrl = computed(() => {
  if (!props.file) return ''
  const url = chatApi.mediaWorkspaceFileUrl(props.uuid, props.visitorId, props.file.path)
  return props.version ? `${url}&_v=${props.version}` : url
})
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
        <img :src="previewUrl" :alt="file.name" />
      </div>
      <div v-else-if="isVideo" class="viewer-media">
        <video :src="mediaUrl" controls playsinline preload="metadata"></video>
      </div>
      <div v-else-if="isAudio" class="viewer-media">
        <audio :src="mediaUrl" controls preload="metadata"></audio>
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
