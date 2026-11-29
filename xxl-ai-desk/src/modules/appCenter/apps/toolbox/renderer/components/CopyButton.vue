<script setup lang="ts">
/*
 * 工具箱复制按钮：复制成功后就地切换为「已复制」，1.5 秒后复原。
 * @author xuxueli 2026-11-29
 */
import { onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Check, CopyDocument } from '@element-plus/icons-vue'
import { DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'

const props = withDefaults(
  defineProps<{
    /* 待复制文本 */
    text: string
    /* 仅图标（用于密集结果行） */
    compact?: boolean
    /* 是否禁用 */
    disabled?: boolean
  }>(),
  { compact: false, disabled: false }
)

/* 复制反馈态 */
const copied = ref(false)
let resetTimer = 0

/* 写剪贴板：优先 Clipboard API，失败时降级临时文本域 */
async function writeClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    document.body.removeChild(textarea)
    return ok
  }
}

async function copy(): Promise<void> {
  if (props.disabled || !props.text) {
    return
  }
  if (!(await writeClipboard(props.text))) {
    ElMessage.error(t('toolbox.common.copyFailed'))
    return
  }
  copied.value = true
  window.clearTimeout(resetTimer)
  resetTimer = window.setTimeout(() => {
    copied.value = false
  }, 1500)
}

onBeforeUnmount(() => window.clearTimeout(resetTimer))
</script>

<template>
  <DeskTooltip :content="copied ? t('toolbox.common.copied') : t('toolbox.common.copy')">
    <button
      class="toolbox-button copy-button"
      :class="{ compact, copied }"
      type="button"
      :disabled="disabled || !text"
      @click="copy"
    >
      <el-icon><Check v-if="copied" /><CopyDocument v-else /></el-icon>
      <span v-if="!compact">{{ copied ? t('toolbox.common.copied') : t('toolbox.common.copy') }}</span>
    </button>
  </DeskTooltip>
</template>

<style scoped lang="scss">
.copy-button {
  justify-content: center;
}

.copy-button.compact {
  width: 28px;
  height: 28px;
  padding: 0;
  border-color: transparent;
  background: transparent;
  color: var(--desk-text-tertiary);
}

.copy-button.compact:hover:not(:disabled) {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.copy-button.copied {
  color: var(--desk-success);
}
</style>
