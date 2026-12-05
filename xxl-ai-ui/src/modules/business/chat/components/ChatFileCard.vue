<!--
  ChatFileCard（工作区文件卡片）
  类型徽标 + 文件名 + 体积 + 下载；输入框待发送附件与用户消息附件共用。
-->
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { extensionOf, formatFileSize } from '@/utils/fileTypes'
import { downloadChatFile } from '../utils/file'
import type { SessionAttachment } from '@/modules/business/session/types'

const props = defineProps<{
  file: SessionAttachment
  /** 是否展示移除按钮（输入框待发送态） */
  removable?: boolean
  /** 下载地址（由父级按 uuid + visitorId 拼接） */
  downloadUrl: string
}>()
const emit = defineEmits<{ remove: [] }>()

/** 扩展名徽标：Excel / PPT / Word 等无需额外图标即可区分 */
const badge = computed(() => {
  const extension = extensionOf(props.file.name).replace(/^\./, '')
  return extension ? extension.toUpperCase().slice(0, 4) : 'FILE'
})

/** 点击下载：取消不提示，失败给出可读原因 */
function download(): void {
  void downloadChatFile(props.downloadUrl, props.file.name)
}

/** 移除待发送附件（不删除工作区文件由父级负责回收 tmp 副本） */
function remove(): void {
  emit('remove')
}
</script>

<template>
  <div class="file-card" :title="file.path">
    <button type="button" class="file-card-main" @click="download">
      <span class="file-card-badge">{{ badge }}</span>
      <span class="file-card-body">
        <span class="file-card-name">{{ file.name }}</span>
        <span class="file-card-meta">{{ formatFileSize(file.size) }}</span>
      </span>
      <span class="file-card-action" :aria-label="t('common.download')">
        <el-icon><Download /></el-icon>
      </span>
    </button>
    <button v-if="removable" type="button" class="file-card-remove" :title="t('common.delete')" @click="remove">
      <el-icon><Close /></el-icon>
    </button>
  </div>
</template>

<style scoped>
.file-card {
  display: inline-flex;
  align-items: stretch;
  max-width: 260px;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 7px;
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-regular);
  font-size: 12px;
}

.file-card-main {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 3px 7px 3px 3px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: inherit;
  text-align: left;
  cursor: pointer;
}

.file-card-main:hover {
  background: var(--el-color-primary-light-9);
}

.file-card-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 22px;
  height: 22px;
  padding: 0 3px;
  border-radius: 5px;
  background: var(--el-bg-color);
  color: var(--el-text-color-secondary);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.file-card-body {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.file-card-name {
  max-width: 160px;
  overflow: hidden;
  color: var(--el-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-card-meta {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  font-size: 10px;
}

.file-card-action {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
}

.file-card-main:hover .file-card-action {
  color: var(--el-color-primary);
}

.file-card-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  padding: 0;
  border: none;
  border-left: 1px solid var(--el-border-color-lighter);
  background: transparent;
  color: var(--el-text-color-placeholder);
  font-size: 11px;
  cursor: pointer;
}

.file-card-remove:hover {
  background: var(--el-color-primary-light-9);
  color: var(--el-text-color-primary);
}
</style>
