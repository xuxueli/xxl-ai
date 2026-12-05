<script setup lang="ts">
/*
 * 工作区文件卡片：类型标识 + 文件名 + 体积 + 下载；可选移除按钮。
 * 输入框待发送附件与用户消息附件共用。
 * @author xuxueli 2026-12-06
 */
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { formatFileSize } from '@modules/common/renderer/utils/format'
import { t } from '@modules/common/renderer/i18n'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'

const props = defineProps<{
  file: WorkspaceFile
  /* 是否展示移除按钮（输入框待发送态） */
  removable?: boolean
}>()
const emit = defineEmits<{ remove: [] }>()

/* 扩展名标识：让 Excel / PPT / Word 等卡片无需依赖额外图标也能区分 */
const badge = computed(() => {
  const name = props.file.name
  const dot = name.lastIndexOf('.')
  const extension = dot >= 0 ? name.slice(dot + 1) : ''
  return extension ? extension.toUpperCase().slice(0, 4) : 'FILE'
})

/* 保存到本地：取消不提示，失败给出可读原因 */
async function download(): Promise<void> {
  try {
    await api.shell.saveFile(props.file.path, props.file.name)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  }
}

/* 移除待发送附件（不删除工作区文件） */
function remove(): void {
  emit('remove')
}
</script>

<template>
  <div class="file-card" :title="file.path">
    <button type="button" class="file-card-main" @click="download">
      <span class="file-card-badge" :class="`is-${file.kind}`">{{ badge }}</span>
      <span class="file-card-body">
        <span class="file-card-name">{{ file.name }}</span>
        <span class="file-card-meta">{{ formatFileSize(file.size) }}</span>
      </span>
      <span class="file-card-action" :aria-label="t('common.download')">
        <el-icon><Download /></el-icon>
      </span>
    </button>
    <button
      v-if="removable"
      type="button"
      class="file-card-remove"
      :title="t('chat.attachRemove')"
      @click="remove"
    >
      <el-icon><Close /></el-icon>
    </button>
  </div>
</template>

<style scoped lang="scss">
.file-card {
  display: inline-flex;
  align-items: stretch;
  max-width: 260px;
  border: 1px solid var(--desk-border);
  border-radius: 7px;
  background: var(--desk-segment-bg);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  overflow: hidden;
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
  background: var(--desk-primary-soft);
}

.file-card-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 22px;
  height: 22px;
  padding: 0 3px;
  border-radius: 5px;  background: var(--desk-surface-elevated);
  color: var(--desk-text-tertiary);
  font-size: 8px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.file-card-badge.is-excel {
  color: #1f7a4d;
}

.file-card-badge.is-word {
  color: #2b579a;
}

.file-card-badge.is-ppt {
  color: #c43e1c;
}

.file-card-badge.is-pdf {
  color: #b3261e;
}

.file-card-badge.is-image {
  color: #7a4d9e;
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
  color: var(--desk-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-card-meta {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  font-size: 10px;
}

.file-card-action {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  font-size: 12px;
}

.file-card-main:hover .file-card-action {
  color: var(--desk-text);
}

.file-card-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  padding: 0;
  border: none;
  border-left: 1px solid var(--desk-border);
  background: transparent;
  color: var(--desk-text-tertiary);
  font-size: 11px;
  cursor: pointer;
}

.file-card-remove:hover {
  color: var(--desk-text);
  background: var(--desk-primary-soft);
}
</style>
