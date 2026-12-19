<!--
  TraceText（会话轨迹文本块）
  展示请求 / 响应 / 参数 / 详情等长文本，悬停显示浮动复制按钮（对齐 Desk 观测文本块）。
-->
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'

const props = defineProps<{
  /** 展示文本 */
  text: string
  /** 错误态文本 */
  error?: boolean
  /** 正文类文本：不限制高度，随详情区整体滚动 */
  content?: boolean
}>()

/** 已复制态 */
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

/** 复制文本到剪贴板 */
async function copy(): Promise<void> {
  const ok = await copyText(props.text)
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
  }, 1200)
}

onBeforeUnmount(() => {
  if (copiedTimer) {
    clearTimeout(copiedTimer)
    copiedTimer = undefined
  }
})
</script>

<template>
  <div class="trace-text-wrap">
    <pre class="trace-text" :class="{ 'is-error': error, 'is-content': content }">{{ text }}</pre>
    <button
      v-if="text"
      type="button"
      class="trace-copy"
      :title="copied ? t('business.chat.copySuccess') : t('common.copy')"
      @click.stop="copy"
    >
      <el-icon><Check v-if="copied" /><CopyDocument v-else /></el-icon>
      <span>{{ copied ? t('business.chat.copySuccess') : t('common.copy') }}</span>
    </button>
  </div>
</template>

<style scoped>
.trace-text-wrap {
  position: relative;
}

/* 消息正文：高度随内容自适应，由右侧详情区统一滚动，避免出现嵌套滚动条 */
.trace-text {
  margin: 0;
  padding: 8px 10px;
  max-height: 320px;
  overflow: auto;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

.trace-text.is-content {
  max-height: none;
  overflow: visible;
}

.trace-text.is-error {
  color: var(--el-color-danger);
}

/* 悬停显示复制按钮，避免常驻占用空间 */
.trace-copy {
  position: absolute;
  top: 6px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-bg-color-overlay);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.trace-copy:hover {
  color: var(--el-text-color-primary);
}

.trace-text-wrap:hover .trace-copy,
.trace-copy:focus-visible {
  opacity: 1;
}
</style>
