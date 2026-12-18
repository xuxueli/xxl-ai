<script setup lang="ts">
/*
 * 只读文本块：与页面背景区分，悬停显示复制按钮。
 * @author xuxueli 2026-12-05
 */
import { onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'

const props = defineProps<{
  /* 展示文本 */
  value: string
  /* 最小行数 */
  minRows?: number
  /* 最大行数 */
  maxRows?: number
}>()

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

/* 复制文本到剪贴板 */
async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.value)
    copied.value = true
    if (copiedTimer) {
      clearTimeout(copiedTimer)
    }
    copiedTimer = setTimeout(() => {
      copied.value = false
      copiedTimer = undefined
    }, 1200)
  } catch {
    ElMessage.error(t('common.copyFailed'))
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) {
    clearTimeout(copiedTimer)
    copiedTimer = undefined
  }
})
</script>

<template>
  <div class="observation-text">
    <el-input
      class="text-input"
      type="textarea"
      readonly
      resize="none"
      :autosize="{ minRows: minRows ?? 4, maxRows: maxRows ?? 30 }"
      :model-value="value"
    />
    <button
      v-if="value"
      type="button"
      class="copy-button"
      :title="copied ? t('common.copied') : t('common.copy')"
      @click="copy"
    >
      <el-icon><Check v-if="copied" /><CopyDocument v-else /></el-icon>
      <span>{{ copied ? t('common.copied') : t('common.copy') }}</span>
    </button>
  </div>
</template>

<style scoped lang="scss">
.observation-text {
  position: relative;
}

.text-input :deep(.el-textarea__inner) {
  padding: 10px;
  border: 1px solid var(--desk-border-soft);
  border-radius: var(--desk-radius-md);
  background-color: var(--desk-code-bg);
  color: var(--desk-text);
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
  box-shadow: none;
  cursor: default;
}

/* 悬停显示复制按钮，避免常驻占用空间 */
.copy-button {
  position: absolute;
  top: 6px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: 1px solid var(--desk-border-soft);
  border-radius: var(--desk-radius-sm);
  background: var(--desk-surface-elevated);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.copy-button:hover {
  color: var(--desk-text);
}

.observation-text:hover .copy-button,
.copy-button:focus-visible {
  opacity: 1;
}
</style>
