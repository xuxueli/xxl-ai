<script setup lang="ts">
/*
 * 文本处理工具：行级清理、去重、排序、反转、行号与统计。
 * @author xuxueli 2026-11-29
 */
import { computed, toRef } from 'vue'
import { Delete } from '@element-plus/icons-vue'
import { DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import { toolboxState } from '../../store'
import { applyTextOperation, textStats, type TextOperation } from '../../utils/text'
import CopyButton from '../CopyButton.vue'
import ToolPane from '../ToolPane.vue'

/* 输入与输出：绑到工具箱状态，离开页面后再返回仍保留 */
const input = toRef(toolboxState.text, 'input')
const output = toRef(toolboxState.text, 'output')

/* 操作列表 */
const operations = computed<Array<{ value: TextOperation; label: string }>>(() => [
  { value: 'trim', label: t('toolbox.text.trim') },
  { value: 'removeEmpty', label: t('toolbox.text.removeEmpty') },
  { value: 'dedupe', label: t('toolbox.text.dedupe') },
  { value: 'sort', label: t('toolbox.text.sort') },
  { value: 'reverse', label: t('toolbox.text.reverse') },
  { value: 'numbering', label: t('toolbox.text.numbering') }
])

/* 输入统计 */
const stats = computed(() => textStats(input.value))
const statsText = computed(() =>
  t('toolbox.text.stats', [
    String(stats.value.chars),
    String(stats.value.charsNoSpace),
    String(stats.value.words),
    String(stats.value.lines)
  ])
)

/* 执行操作 */
function apply(operation: TextOperation): void {
  output.value = applyTextOperation(input.value, operation)
}

/* 结果回填输入，便于连续处理 */
function useAsInput(): void {
  input.value = output.value
  output.value = ''
}

/* 清空 */
function clear(): void {
  input.value = ''
  output.value = ''
}
</script>

<template>
  <div class="toolbox-tool">
    <div class="toolbox-grid">
      <ToolPane class="text-input-pane" :title="t('toolbox.common.input')">
        <template #actions>
          <div class="toolbox-segmented">
            <button
              v-for="operation in operations"
              :key="operation.value"
              class="toolbox-segmented-item"
              type="button"
              :disabled="!input"
              @click="apply(operation.value)"
            >
              {{ operation.label }}
            </button>
          </div>
          <div class="toolbox-toolbar-spacer"></div>
          <DeskTooltip :content="t('toolbox.common.clear')">
            <button class="toolbox-icon-button" type="button" @click="clear">
              <el-icon><Delete /></el-icon>
            </button>
          </DeskTooltip>
        </template>

        <div class="text-input">
          <textarea
            v-model="input"
            class="toolbox-textarea"
            spellcheck="false"
            :placeholder="t('toolbox.text.placeholder')"
          ></textarea>
          <div class="text-stats">{{ statsText }}</div>
        </div>
      </ToolPane>

      <ToolPane :title="t('toolbox.common.output')">
        <template #actions>
          <button
            class="toolbox-button"
            type="button"
            :disabled="!output"
            @click="useAsInput"
          >
            {{ t('toolbox.common.useAsInput') }}
          </button>
          <CopyButton :text="output" compact />
        </template>
        <pre v-if="output" class="toolbox-output wrap">{{ output }}</pre>
        <div v-else class="toolbox-empty">{{ t('toolbox.text.emptyOutput') }}</div>
      </ToolPane>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* 输入面板：操作组紧跟标题左对齐，右侧只保留清空 */
.text-input-pane :deep(.tool-pane-actions) {
  justify-content: flex-start;
}

.text-input {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.text-input .toolbox-textarea {
  flex: 1;
  min-height: 0;
  height: auto;
}

.text-stats {
  flex-shrink: 0;
  padding: 5px 10px;
  border-top: 1px solid var(--desk-border);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-2xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
