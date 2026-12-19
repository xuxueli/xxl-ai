<script setup lang="ts">
/*
 * 文本对比工具：行级差异，支持统一 / 并排视图与差异复制。
 * @author xuxueli 2026-11-29
 */
import { computed, onBeforeUnmount, ref, toRef, watch } from 'vue'
import { Delete, Switch } from '@element-plus/icons-vue'
import { DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import {
  DIFF_MAX_LINES,
  diffText,
  pairDiff,
  toUnifiedText,
  type DiffResult
} from '../../utils/diff'
import { textStats } from '../../utils/text'
import { toolboxState } from '../../store'
import CopyButton from '../CopyButton.vue'
import SegmentedControl from '../SegmentedControl.vue'
import ToolPane from '../ToolPane.vue'

/* 两侧文本与视图模式：绑到工具箱状态，离开页面后再返回仍保留 */
const original = toRef(toolboxState.diff, 'original')
const changed = toRef(toolboxState.diff, 'changed')
const view = toRef(toolboxState.diff, 'view')

/* 对比结果：null 表示未对比，tooLarge 表示超过上限 */
const result = ref<DiffResult | null>(null)
const tooLarge = ref(false)
let diffTimer = 0

/* 视图选项 */
const viewOptions = computed(() => [
  { value: 'unified', label: t('toolbox.diff.unified') },
  { value: 'split', label: t('toolbox.diff.split') }
])

/* 是否有输入 */
const hasInput = computed(() => original.value !== '' || changed.value !== '')

/* 两侧是否一致 */
const identical = computed(
  () => Boolean(result.value) && result.value!.added === 0 && result.value!.removed === 0
)

/* 复制用的统一差异文本 */
const unifiedText = computed(() => (result.value ? toUnifiedText(result.value.lines) : ''))

/* 并排展示行 */
const pairs = computed(() => (result.value ? pairDiff(result.value.lines) : []))

/* 单侧统计：字符数与行数 */
function statsText(text: string): string {
  const stats = textStats(text)
  return t('toolbox.common.stats', [String(stats.chars), String(stats.lines)])
}

const originalStatsText = computed(() => statsText(original.value))
const changedStatsText = computed(() => statsText(changed.value))

/* 重新对比 */
function recompute(): void {
  const next = diffText(original.value, changed.value)
  tooLarge.value = next === null
  result.value = next
}

/* 输入变化：250ms 去抖后自动对比 */
watch(
  [original, changed],
  () => {
    window.clearTimeout(diffTimer)
    diffTimer = window.setTimeout(recompute, 250)
  },
  { immediate: true }
)

/* 交换两侧文本 */
function swap(): void {
  const left = original.value
  original.value = changed.value
  changed.value = left
}

/* 清空 */
function clear(): void {
  original.value = ''
  changed.value = ''
  result.value = null
  tooLarge.value = false
}

onBeforeUnmount(() => window.clearTimeout(diffTimer))
</script>

<template>
  <div class="toolbox-tool">
    <div class="toolbox-toolbar">
      <SegmentedControl v-model="view" :options="viewOptions" />
      <div class="toolbox-toolbar-spacer"></div>
      <template v-if="result && hasInput && !identical">
        <span class="diff-stat add">{{ t('toolbox.diff.added', [String(result.added)]) }}</span>
        <span class="diff-stat remove">
          {{ t('toolbox.diff.removed', [String(result.removed)]) }}
        </span>
      </template>
      <button class="toolbox-button" type="button" @click="swap">
        <el-icon><Switch /></el-icon>
        {{ t('toolbox.common.swap') }}
      </button>
      <DeskTooltip :content="t('toolbox.common.clear')">
        <button class="toolbox-icon-button" type="button" @click="clear">
          <el-icon><Delete /></el-icon>
        </button>
      </DeskTooltip>
    </div>

    <div class="diff-inputs">
      <ToolPane :title="t('toolbox.diff.original')">
        <div class="diff-input">
          <textarea
            v-model="original"
            class="toolbox-textarea"
            spellcheck="false"
            :placeholder="t('toolbox.diff.placeholder')"
          ></textarea>
          <div class="toolbox-stats">{{ originalStatsText }}</div>
        </div>
      </ToolPane>
      <ToolPane :title="t('toolbox.diff.changed')">
        <div class="diff-input">
          <textarea
            v-model="changed"
            class="toolbox-textarea"
            spellcheck="false"
            :placeholder="t('toolbox.diff.placeholder')"
          ></textarea>
          <div class="toolbox-stats">{{ changedStatsText }}</div>
        </div>
      </ToolPane>
    </div>

    <ToolPane :title="t('toolbox.diff.result')" class="diff-result-pane">
      <template #actions>
        <CopyButton :text="unifiedText" compact />
      </template>

      <div v-if="tooLarge" class="toolbox-empty">
        {{ t('toolbox.diff.tooLarge', [String(DIFF_MAX_LINES)]) }}
      </div>
      <div v-else-if="!hasInput" class="toolbox-empty">{{ t('toolbox.diff.emptyResult') }}</div>
      <div v-else-if="identical" class="toolbox-empty">{{ t('toolbox.diff.identical') }}</div>
      <div v-else-if="result" class="diff-view">
        <template v-if="view === 'unified'">
          <div
            v-for="(line, index) in result.lines"
            :key="index"
            class="diff-line"
            :class="line.type"
          >
            <span class="diff-gutter">{{ line.oldLine ?? '' }}</span>
            <span class="diff-gutter">{{ line.newLine ?? '' }}</span>
            <span class="diff-sign">
              {{ line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ' }}
            </span>
            <span class="diff-text">{{ line.text || ' ' }}</span>
          </div>
        </template>
        <template v-else>
          <div v-for="(pair, index) in pairs" :key="index" class="diff-split-row">
            <div class="diff-cell" :class="pair.left?.type">
              <span class="diff-gutter">{{ pair.left?.oldLine ?? '' }}</span>
              <span class="diff-sign">{{ pair.left?.type === 'remove' ? '-' : ' ' }}</span>
              <span class="diff-text">{{ pair.left?.text || ' ' }}</span>
            </div>
            <div class="diff-cell" :class="pair.right?.type">
              <span class="diff-gutter">{{ pair.right?.newLine ?? '' }}</span>
              <span class="diff-sign">{{ pair.right?.type === 'add' ? '+' : ' ' }}</span>
              <span class="diff-text">{{ pair.right?.text || ' ' }}</span>
            </div>
          </div>
        </template>
      </div>
    </ToolPane>
  </div>
</template>

<style scoped lang="scss">
.diff-inputs {
  flex: 0 0 34%;
  min-height: 120px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.diff-result-pane {
  flex: 1;
  min-height: 0;
}

/* 单侧输入容器：文本区占满剩余高度，底部保留统计条 */
.diff-input {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.diff-input .toolbox-textarea {
  flex: 1;
  min-height: 0;
  height: auto;
}

.diff-stat {
  padding: 0 2px;
  font-size: var(--desk-font-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.diff-stat.add {
  color: var(--desk-success);
}

.diff-stat.remove {
  color: var(--desk-danger);
}

.diff-view {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: var(--desk-code-bg);
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-xs);
  line-height: 20px;
}

.diff-line,
.diff-cell {
  display: flex;
  align-items: flex-start;
  min-height: 20px;
  white-space: pre;
}

.diff-line.add,
.diff-cell.add {
  background: color-mix(in srgb, var(--desk-success) 9%, transparent);
}

.diff-line.remove,
.diff-cell.remove {
  background: color-mix(in srgb, var(--desk-danger) 9%, transparent);
}

.diff-gutter {
  flex-shrink: 0;
  width: 42px;
  padding-right: 8px;
  text-align: right;
  color: var(--desk-text-tertiary);
  user-select: none;
  border-right: 1px solid var(--desk-border-soft);
}

.diff-sign {
  flex-shrink: 0;
  width: 16px;
  text-align: center;
  color: var(--desk-text-tertiary);
  user-select: none;
}

.diff-line.add .diff-sign {
  color: var(--desk-success);
}

.diff-line.remove .diff-sign {
  color: var(--desk-danger);
}

.diff-text {
  flex: 1;
  min-width: 0;
  padding: 0 8px 0 2px;
  color: var(--desk-text);
}

.diff-split-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.diff-cell {
  min-width: 0;
  overflow: hidden;
}

.diff-cell + .diff-cell {
  border-left: 1px solid var(--desk-border-soft);
}
</style>
