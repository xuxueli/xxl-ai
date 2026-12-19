<script setup lang="ts">
/*
 * JSON 工具：左侧编辑原文并就地格式化 / 压缩 / 转义，右侧以树视图展示解析结果。
 * @author xuxueli 2026-11-29
 */
import { computed, ref, toRef } from 'vue'
import { CircleCheck, Delete, Warning } from '@element-plus/icons-vue'
import { CodeEditor, DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import {
  escapeJson,
  formatJson,
  JSON_MAX_CHARS,
  minifyJson,
  parseJson,
  unescapeJson,
  type JsonError
} from '../../utils/json'
import { textStats } from '../../utils/text'
import { toolboxState } from '../../store'
import CopyButton from '../CopyButton.vue'
import ToolPane from '../ToolPane.vue'
import JsonTreeNode from './JsonTreeNode.vue'

/* 示例 JSON：与界面语言无关，仅作为数据样例 */
const SAMPLE_JSON = `{
  "name": "xxl-ai",
  "features": ["format", "minify", "escape", "tree view"],
  "enabled": true,
  "meta": {
    "stars": 1024,
    "tags": null
  }
}`

/* 输入与缩进：绑到工具箱状态，离开页面后再返回仍保留；缩进同时用于格式化与树视图右侧复制内容 */
const input = toRef(toolboxState.json, 'input')
const indent = toRef(toolboxState.json, 'indent')

/* 解析结果：输入为空时不校验，也不渲染树 */
const parsed = computed(() => parseJson(input.value))

/* 是否超过处理上限：超限后禁用格式化 / 压缩，只保留转义等轻量操作 */
const overLimit = computed(() => parsed.value.error?.tooLarge === true)

/* 上限展示：由常量换算，避免文案与实现脱节 */
const limitLabel = `${JSON_MAX_CHARS / 1_000_000} MB`

/* 输入统计：字符数与行数 */
const inputStatsText = computed(() => {
  const stats = textStats(input.value)
  return t('toolbox.common.stats', [String(stats.chars), String(stats.lines)])
})

/* 校验状态：空输入不展示 */
const status = computed(() => {
  if (!input.value.trim()) {
    return { type: 'muted', text: '' }
  }
  if (overLimit.value) {
    return { type: 'error', text: t('toolbox.json.tooLarge', [limitLabel]) }
  }
  if (parsed.value.error) {
    return { type: 'error', text: t('toolbox.json.invalid') }
  }
  return { type: 'ok', text: t('toolbox.json.valid') }
})

/* 错误文案：有行列时补充位置，超限只提示上限 */
const errorText = computed(() => {
  const error: JsonError | undefined = parsed.value.error
  if (!error) {
    return ''
  }
  if (error.tooLarge) {
    return t('toolbox.json.tooLarge', [limitLabel])
  }
  return error.line && error.column
    ? t('toolbox.json.invalidAt', [error.message, String(error.line), String(error.column)])
    : t('toolbox.json.invalidPlain', [error.message])
})

/* 复制内容：按当前缩进格式化的 JSON */
const copyText = computed(() => formatJson(input.value, Number(indent.value)).value)

/* 缩进选项 */
const indentOptions = computed(() => [
  { value: '2', label: t('toolbox.json.indent2') },
  { value: '4', label: t('toolbox.json.indent4') }
])

/* 树视图全局展开状态与指令版本 */
const treeMode = toRef(toolboxState.json, 'treeMode')
const treeVersion = ref(0)

/* 左侧操作：全部作用于左侧输入内容 */
function formatInput(): void {
  const result = formatJson(input.value, Number(indent.value))
  if (!result.error) {
    input.value = result.value
  }
}

function minifyInput(): void {
  const result = minifyJson(input.value)
  if (!result.error) {
    input.value = result.value
  }
}

function escapeInput(): void {
  input.value = escapeJson(input.value)
}

function unescapeInput(): void {
  input.value = unescapeJson(input.value)
}

function loadSample(): void {
  input.value = SAMPLE_JSON
}

function clear(): void {
  input.value = ''
}

/* 展开 / 折叠全部节点 */
function expandAll(): void {
  treeMode.value = 'expanded'
  treeVersion.value++
}

function collapseAll(): void {
  treeMode.value = 'collapsed'
  treeVersion.value++
}
</script>

<template>
  <div class="toolbox-tool">
    <div class="toolbox-grid">
      <ToolPane class="json-input-pane" :title="t('toolbox.common.input')">
        <template #actions>
          <div class="toolbox-segmented">
            <button
              class="toolbox-segmented-item primary"
              type="button"
              :disabled="overLimit"
              @click="formatInput"
            >
              {{ t('toolbox.json.format') }}
            </button>
            <button
              class="toolbox-segmented-item"
              type="button"
              :disabled="overLimit"
              @click="minifyInput"
            >
              {{ t('toolbox.json.minify') }}
            </button>
            <button class="toolbox-segmented-item" type="button" @click="escapeInput">
              {{ t('toolbox.json.escape') }}
            </button>
            <button class="toolbox-segmented-item" type="button" @click="unescapeInput">
              {{ t('toolbox.json.unescape') }}
            </button>
            <button class="toolbox-segmented-item" type="button" @click="loadSample">
              {{ t('toolbox.json.sample') }}
            </button>
          </div>
          <span class="json-toolbar-spacer"></span>
          <span v-if="status.text" class="toolbox-status" :class="status.type">
            <el-icon><CircleCheck v-if="status.type === 'ok'" /><Warning v-else /></el-icon>
            {{ status.text }}
          </span>
          <DeskTooltip :content="t('toolbox.common.clear')">
            <button class="toolbox-icon-button" type="button" @click="clear">
              <el-icon><Delete /></el-icon>
            </button>
          </DeskTooltip>
          <CopyButton :text="copyText" compact :disabled="!copyText" />
        </template>

        <div class="json-input">
          <CodeEditor v-model="input" file-name="input.json" />
          <div class="toolbox-stats">{{ inputStatsText }}</div>
        </div>
      </ToolPane>

      <ToolPane :title="t('toolbox.common.output')">
        <template #actions>
          <div class="toolbox-segmented">
            <button
              class="toolbox-segmented-item"
              :class="{ active: treeMode === 'expanded' }"
              type="button"
              @click="expandAll"
            >
              {{ t('toolbox.json.expandAll') }}
            </button>
            <button
              class="toolbox-segmented-item"
              :class="{ active: treeMode === 'collapsed' }"
              type="button"
              @click="collapseAll"
            >
              {{ t('toolbox.json.collapseAll') }}
            </button>
          </div>
          <span class="json-toolbar-spacer"></span>
          <label class="json-indent">
            <span class="json-indent-label">{{ t('toolbox.json.indent') }}</span>
            <el-select
              v-model="indent"
              class="json-indent-select"
              popper-class="json-indent-popper"
            >
              <el-option
                v-for="option in indentOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </label>
        </template>

        <div class="json-tree-body">
          <div v-if="parsed.error" class="toolbox-error">{{ errorText }}</div>
          <JsonTreeNode
            v-else-if="parsed.value !== undefined"
            :value="parsed.value"
            :depth="0"
            :mode="treeMode"
            :version="treeVersion"
          />
          <div v-else class="toolbox-empty">{{ t('toolbox.json.emptyOutput') }}</div>
        </div>
      </ToolPane>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* 输入面板：动作按钮紧跟标题左对齐，右侧只保留校验状态与清空 */
.json-input-pane :deep(.tool-pane-actions) {
  justify-content: flex-start;
}

/* 操作区弹簧：把校验状态与清空推到右侧 */
.json-toolbar-spacer {
  flex: 1;
}

/* 输入容器：编辑器占满剩余高度，底部保留统计条 */
.json-input {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.json-indent {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.json-indent-label {
  flex-shrink: 0;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  white-space: nowrap;
}

.json-indent-select {
  width: 92px;
}

/* 下拉框与工具栏按钮同尺寸：28px 高、6px 圆角、12px 字号 */
.json-indent-select :deep(.el-select__wrapper) {
  min-height: var(--desk-control-sm);
  height: var(--desk-control-sm);
  padding: 0 8px;
  border-radius: var(--desk-radius-sm);
  background: var(--desk-surface-elevated);
  box-shadow: 0 0 0 1px var(--desk-border) inset;
}

.json-indent-select :deep(.el-select__selected-item) {
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
}

.json-indent-select :deep(.el-select__caret) {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

/* 树视图容器：可滚动，与编辑器背景一致 */
.json-tree-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 8px 0;
  background: var(--desk-code-bg);
}

/* 缩进下拉弹层：teleport 到 body，按 popper-class 限定作用域 */
:global(.json-indent-popper.el-popper) {
  padding: 4px;
  border-radius: var(--desk-radius-md);
  border-color: var(--desk-border);
  box-shadow: var(--desk-shadow);
}

:global(.json-indent-popper .el-select-dropdown__list) {
  padding: 0;
}

:global(.json-indent-popper .el-select-dropdown__item) {
  height: 28px;
  padding: 0 10px;
  border-radius: var(--desk-radius-sm);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  line-height: 28px;
}

:global(.json-indent-popper .el-select-dropdown__item.is-hovering) {
  background: var(--desk-primary-soft);
}

:global(.json-indent-popper .el-select-dropdown__item.is-selected) {
  color: var(--desk-text);
  font-weight: 600;
}
</style>

