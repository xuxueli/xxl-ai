<script setup lang="ts">
/*
 * JSON 树节点：按值类型渲染键值与子节点，支持全局展开 / 折叠与单节点开关。
 * @author xuxueli 2026-11-29
 */
import { computed, ref, watch } from 'vue'
import { CaretRight } from '@element-plus/icons-vue'

const props = defineProps<{
  /* 当前节点值 */
  value: unknown
  /* 键名或数组下标，根节点为空 */
  label?: string
  /* 是否为数组下标：下标直接展示，对象键带引号 */
  indexLabel?: boolean
  /* 层级，用于缩进 */
  depth: number
  /* 全局展开状态 */
  mode: 'expanded' | 'collapsed'
  /* 全局展开指令版本：每次展开 / 折叠自增 */
  version: number
}>()

/* 节点类型 */
const kind = computed<'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'>(() => {
  if (Array.isArray(props.value)) {
    return 'array'
  }
  if (props.value === null) {
    return 'null'
  }
  if (typeof props.value === 'object') {
    return 'object'
  }
  return typeof props.value as 'string' | 'number' | 'boolean'
})

/* 是否为可展开节点 */
const branch = computed(() => kind.value === 'object' || kind.value === 'array')

/* 子节点：数组用下标，对象用键 */
const entries = computed<Array<{ key: string; value: unknown }>>(() => {
  if (kind.value === 'array') {
    return (props.value as unknown[]).map((item, index) => ({ key: String(index), value: item }))
  }
  if (kind.value === 'object') {
    return Object.entries(props.value as Record<string, unknown>).map(([key, value]) => ({
      key,
      value
    }))
  }
  return []
})

/* 括号与数量：折叠时只展示摘要 */
const openBrace = computed(() => (kind.value === 'array' ? '[' : '{'))
const closeBrace = computed(() => (kind.value === 'array' ? ']' : '}'))

/* 叶子节点展示值 */
const primitiveText = computed(() => {
  if (kind.value === 'string') {
    return JSON.stringify(props.value)
  }
  return String(props.value)
})

/* 展开状态：默认展开，跟随全局展开 / 折叠指令 */
const open = ref(true)
watch(
  () => props.version,
  () => {
    if (props.mode === 'expanded') {
      open.value = true
    } else if (props.mode === 'collapsed') {
      open.value = false
    }
  }
)
</script>

<template>
  <div class="json-node">
    <div class="json-node-row" :style="{ paddingLeft: `${depth * 16}px` }">
      <button
        v-if="branch"
        class="json-node-toggle"
        type="button"
        @click="open = !open"
      >
        <el-icon :class="{ rotated: open }"><CaretRight /></el-icon>
      </button>
      <span v-else class="json-node-toggle-placeholder"></span>

      <span v-if="label !== undefined" class="json-node-key" :class="{ index: indexLabel }">
        {{ indexLabel ? label : `"${label}"` }}
      </span>
      <span v-if="label !== undefined" class="json-node-colon">:</span>

      <template v-if="branch">
        <span class="json-node-brace">{{ openBrace }}</span>
        <span v-if="open" class="json-node-count">{{ entries.length }}</span>
        <span v-else class="json-node-ellipsis">…{{ closeBrace }}</span>
      </template>
      <span v-else class="json-node-value" :class="kind">{{ primitiveText }}</span>
    </div>

    <template v-if="branch && open">
      <JsonTreeNode
        v-for="entry in entries"
        :key="entry.key"
        :value="entry.value"
        :label="entry.key"
        :index-label="kind === 'array'"
        :depth="depth + 1"
        :mode="mode"
        :version="version"
      />
    </template>
  </div>
</template>

<style scoped lang="scss">
.json-node {
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, 'Cascadia Code',
    'Liberation Mono', monospace;
  font-size: var(--desk-font-sm);
  line-height: var(--toolbox-code-line-height, 22px);
}

.json-node-row {
  display: flex;
  align-items: baseline;
  gap: 4px;
  padding-right: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

.json-node-row:hover {
  background: var(--desk-primary-soft);
}

/* 展开按钮：与文字基线对齐，折叠占位保证同级键对齐 */
.json-node-toggle {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--desk-text-tertiary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transform: translateY(2px);
}

.json-node-toggle .el-icon {
  font-size: 10px;
  transition: transform 0.15s ease;
}

.json-node-toggle .el-icon.rotated {
  transform: rotate(90deg);
}

.json-node-toggle-placeholder {
  flex-shrink: 0;
  width: 14px;
}

/* 键名沿用编辑器 JSON 的 property 色，避免与值同灰或对比不足 */
.json-node-key {
  flex-shrink: 0;
  color: var(--code-blue);
}

.json-node-key.index {
  color: var(--desk-text-tertiary);
}

.json-node-colon {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
}

.json-node-brace {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
}

.json-node-count,
.json-node-ellipsis {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
}

/* 值独占行内剩余宽度并在该宽度内换行，否则 flex 收缩会把它压成一字一列的竖排 */
.json-node-value {
  flex: 1 1 auto;
  min-width: 0;
}

.json-node-value.string {
  color: var(--desk-success);
}

.json-node-value.number {
  color: var(--desk-primary);
}

.json-node-value.boolean {
  color: var(--desk-warning);
}

.json-node-value.null {
  color: var(--desk-text-tertiary);
}
</style>
