<!--
  SessionTrace（会话轨迹）
  消息 → 步骤 → 事件 三层结构：左侧树定位执行节点，右侧查看消息正文、步骤模型请求与事件明细。
-->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElTree } from 'element-plus'
import { t } from '@/i18n'
import MarkdownView from './MarkdownView.vue'
import { stepIcon, stepTitle } from '../config/stepView'
import { toolArgsText, toolView } from '../composables/useToolView'
import { buildMessageSteps } from '../utils/turnSteps'
import { isToolKind } from '../types/step'
import type { Step, StepItem } from '../types'
import type { SessionEvent, SessionMessage } from '@/modules/business/session/types'

const props = defineProps<{
  /** 当前页消息（含 events） */
  messages: SessionMessage[]
  /** 工作区文件地址前缀：Markdown 预览中的文件卡片与聊天区一致 */
  fileLinkBase?: string
}>()

/** 轨迹节点类型：消息 / 步骤 / 事件 */
type TraceNodeKind = 'message' | 'step' | 'item'

/** 轨迹节点 */
interface TraceNode {
  key: string
  kind: TraceNodeKind
  label: string
  meta: string
  status: string
  message?: SessionMessage
  step?: Step
  item?: StepItem
  children?: TraceNode[]
}

/** 当前选中节点 */
const selectedKey = ref('')

/** 消息正文展示方式：正文（原文）/ 预览（Markdown 渲染） */
const contentMode = ref<'text' | 'preview'>('text')

/** 树实例：程序化选中时同步高亮 */
const treeRef = ref<InstanceType<typeof ElTree>>()

/** 文本预览：压成单行并截断 */
function preview(text: string | undefined, max = 42): string {
  const value = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!value) return t('business.chat.trace.emptyContent')
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** 事件标签：类型标题 + 工具参数摘要 */
function itemLabel(item: StepItem): string {
  const { title, separator, detail } = toolView(item)
  if (!isToolKind(item.kind)) {
    return item.result ? `${title} · ${preview(item.result)}` : title
  }
  if (!detail) return title
  return `${title} ${separator ? `${separator} ` : ''}${detail}`
}

/** 消息节点 */
function messageNode(message: SessionMessage, children?: TraceNode[]): TraceNode {
  const role = message.role === 'user'
    ? t('business.chat.trace.userMessage')
    : t('business.chat.trace.assistantMessage')
  return {
    key: `m:${message.id}`,
    kind: 'message',
    label: `#${message.id} ${role} · ${preview(message.content)}`,
    meta: '',
    status: message.status ?? '',
    message,
    children
  }
}

/** 构建消息 → 步骤 → 事件树 */
const tree = computed<TraceNode[]>(() => props.messages.map((message) => {
  if (message.role !== 'assistant') {
    return messageNode(message)
  }
  const steps = buildMessageSteps(message, message.events)
  const stepNodes = steps.map((step) => ({
    key: `s:${step.id}`,
    kind: 'step' as const,
    label: t('business.chat.trace.stepLabel', [step.stepNo]),
    meta: typeof step.durationMs === 'number' ? `${step.durationMs}ms` : '',
    status: step.status,
    step,
    children: step.items.map<TraceNode>((item) => ({
      key: `i:${item.id}`,
      kind: 'item',
      label: itemLabel(item),
      meta: typeof item.durationMs === 'number' && item.durationMs > 0 ? `${item.durationMs}ms` : '',
      status: item.status,
      step,
      item
    }))
  }))
  return messageNode(message, stepNodes)
}))

/** 选中节点 */
const selected = computed(() => {
  const find = (nodes: TraceNode[]): TraceNode | null => {
    for (const node of nodes) {
      if (node.key === selectedKey.value) return node
      const child = node.children ? find(node.children) : null
      if (child) return child
    }
    return null
  }
  return find(tree.value)
})

/** 消息变化（翻页 / 刷新）后清理失效选中项，未选中时默认定位本页最后一条消息（最新） */
watch(tree, () => {
  if (selected.value) return
  selectedKey.value = tree.value[tree.value.length - 1]?.key ?? ''
  void nextTick(() => treeRef.value?.setCurrentKey(selectedKey.value))
}, { immediate: true })

/** 状态文案 */
function statusText(status: string): string {
  if (status === 'running') return t('business.chat.trace.statusRunning')
  if (status === 'success' || status === 'completed') return t('business.chat.trace.statusSuccess')
  if (status === 'aborted') return t('business.chat.trace.statusAborted')
  if (status === 'error' || status === 'failed' || status === 'truncated') return t('business.chat.trace.statusError')
  return status || '—'
}

/** 状态图标 */
function statusIcon(status: string): string {
  if (status === 'running') return 'Loading'
  if (status === 'success' || status === 'completed') return 'CircleCheck'
  return 'CircleClose'
}

/** 步骤模型请求上下文 */
const telemetry = computed(() => selected.value?.step?.telemetry)

/** i18n 合法 key */
type I18nKey = Parameters<typeof t>[0]

/** 数值字段 → 可展示条目：跳过缺失 / 非数值字段 */
function numericEntries(record: unknown, fields: Array<[string, I18nKey]>): Array<{ label: string; value: string }> {
  const values = (record ?? {}) as Record<string, unknown>
  return fields
    .filter(([key]) => Number.isFinite(Number(values[key])))
    .map(([key, labelKey]) => ({ label: t(labelKey), value: String(Number(values[key])) }))
}

/** Token 用量项 */
const tokenEntries = computed(() => numericEntries(telemetry.value?.tokens, [
  ['input', 'business.chat.observation.inputTokens'],
  ['output', 'business.chat.observation.outputTokens'],
  ['cacheRead', 'business.chat.observation.cacheReadTokens'],
  ['cacheWrite', 'business.chat.trace.cacheWriteTokens'],
  ['totalTokens', 'business.chat.observation.totalTokens']
]))

/** 上下文分项 */
const breakdownEntries = computed(() => numericEntries(telemetry.value?.contextBreakdown, [
  ['systemTokens', 'business.chat.observation.systemTokens'],
  ['toolTokens', 'business.chat.observation.toolTokens'],
  ['messageTokens', 'business.chat.observation.messageTokens']
]))

/** 选中节点 */
function onNodeClick(node: TraceNode) {
  selectedKey.value = node.key
  treeRef.value?.setCurrentKey(node.key)
}

/** 文本或占位 */
function textOrEmpty(value?: string): string {
  return value && value.trim() ? value : t('business.chat.trace.emptyContent')
}
</script>

<template>
  <div class="trace">
    <!-- 左侧：消息 → 步骤 → 事件树 -->
    <div class="trace-side">
      <el-empty v-if="tree.length === 0" :description="t('business.chat.trace.empty')" :image-size="50" />
      <el-tree
        v-else
        ref="treeRef"
        :data="tree"
        node-key="key"
        :current-node-key="selectedKey"
        :expand-on-click-node="false"
        highlight-current
        @node-click="onNodeClick"
      >
        <template #default="{ data }">
          <span class="trace-node">
            <el-icon v-if="data.kind === 'item'" class="trace-icon">
              <component :is="stepIcon(data.item?.kind ?? 'unknownTool')" />
            </el-icon>
            <span class="trace-label" :title="data.label">{{ data.label }}</span>
            <span class="trace-tail">
              <el-icon v-if="data.status" class="trace-status" :class="data.status">
                <component :is="statusIcon(data.status)" />
              </el-icon>
              <span v-if="data.meta" class="trace-meta">{{ data.meta }}</span>
            </span>
          </span>
        </template>
      </el-tree>
    </div>

    <!-- 右侧：选中节点详情 -->
    <div class="trace-detail">
      <div v-if="!selected" class="trace-empty">{{ t('business.chat.trace.selectNode') }}</div>

      <!-- 消息详情 -->
      <template v-else-if="selected.kind === 'message' && selected.message">
        <div class="trace-title">{{ t('business.chat.trace.messageDetail') }} <span class="trace-id">#{{ selected.message.id }}</span></div>
        <div class="trace-grid">
          <span>{{ t('business.chat.trace.role') }}</span>
          <span>{{ selected.message.role === 'user' ? t('business.chat.trace.userMessage') : t('business.chat.trace.assistantMessage') }}</span>
          <span>{{ t('business.chat.trace.status') }}</span>
          <span>{{ statusText(selected.message.status ?? '') }}</span>
          <template v-if="selected.message.startedAt">
            <span>{{ t('business.chat.trace.startedAt') }}</span>
            <span>{{ selected.message.startedAt }}</span>
          </template>
          <template v-if="selected.message.endedAt">
            <span>{{ t('business.chat.trace.endedAt') }}</span>
            <span>{{ selected.message.endedAt }}</span>
          </template>
        </div>
        <div class="trace-block">
          <div class="trace-block-head">
            <div class="trace-block-title">{{ t('business.chat.trace.content') }}</div>
            <el-radio-group v-model="contentMode" size="small">
              <el-radio-button value="text">{{ t('business.chat.trace.content') }}</el-radio-button>
              <el-radio-button value="preview">{{ t('business.chat.trace.preview') }}</el-radio-button>
            </el-radio-group>
          </div>
          <pre v-if="contentMode === 'text'" class="trace-text is-content">{{ textOrEmpty(selected.message.content) }}</pre>
          <div v-else class="trace-preview">
            <MarkdownView :content="selected.message.content" :file-link-base="fileLinkBase" />
          </div>
        </div>
        <div v-if="selected.message.error" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.error') }}</div>
          <pre class="trace-text is-error">{{ selected.message.error }}</pre>
        </div>
      </template>

      <!-- 步骤详情：模型请求技术信息 -->
      <template v-else-if="selected.kind === 'step' && selected.step">
        <div class="trace-title">{{ t('business.chat.trace.stepLabel', [selected.step.stepNo]) }}</div>
        <div class="trace-grid">
          <span>{{ t('business.chat.trace.status') }}</span>
          <span>{{ statusText(selected.step.status) }}</span>
          <span>{{ t('business.chat.trace.duration') }}</span>
          <span>{{ selected.step.durationMs != null ? `${selected.step.durationMs}ms` : '—' }}</span>
          <template v-if="selected.step.endedAt">
            <span>{{ t('business.chat.trace.endedAt') }}</span>
            <span>{{ selected.step.endedAt }}</span>
          </template>
        </div>
        <template v-if="telemetry">
          <div class="trace-block">
            <div class="trace-block-title">{{ t('business.chat.trace.telemetry') }}</div>
            <div class="trace-grid">
              <template v-if="telemetry.modelId">
                <span>{{ t('business.chat.trace.model') }}</span>
                <span>{{ telemetry.modelId }}</span>
              </template>
              <template v-if="telemetry.httpStatus">
                <span>{{ t('business.chat.trace.httpStatus') }}</span>
                <span>{{ telemetry.httpStatus }}</span>
              </template>
              <template v-if="telemetry.contextWindow">
                <span>{{ t('business.chat.trace.contextWindow') }}</span>
                <span>{{ telemetry.contextWindow }}</span>
              </template>
            </div>
          </div>
          <div v-if="telemetry.request" class="trace-block">
            <div class="trace-block-title">{{ t('business.chat.trace.request') }}</div>
            <pre class="trace-text">{{ toolArgsText(telemetry.request) }}</pre>
          </div>
          <div v-if="telemetry.response" class="trace-block">
            <div class="trace-block-title">{{ t('business.chat.trace.response') }}</div>
            <pre class="trace-text">{{ toolArgsText(telemetry.response) }}</pre>
          </div>
          <div v-if="tokenEntries.length" class="trace-block">
            <div class="trace-block-title">{{ t('business.chat.trace.tokens') }}</div>
            <div class="trace-grid">
              <template v-for="entry in tokenEntries" :key="entry.label">
                <span>{{ entry.label }}</span>
                <span>{{ entry.value }}</span>
              </template>
            </div>
          </div>
          <div v-if="breakdownEntries.length" class="trace-block">
            <div class="trace-block-title">{{ t('business.chat.trace.contextBreakdown') }}</div>
            <div class="trace-grid">
              <template v-for="entry in breakdownEntries" :key="entry.label">
                <span>{{ entry.label }}</span>
                <span>{{ entry.value }}</span>
              </template>
            </div>
          </div>
        </template>
      </template>

      <!-- 事件详情 -->
      <template v-else-if="selected.kind === 'item' && selected.item">
        <div class="trace-title">{{ t('business.chat.trace.itemDetail') }}</div>
        <div class="trace-grid">
          <span>{{ t('business.chat.trace.type') }}</span>
          <span>{{ stepTitle(selected.item.kind) }}</span>
          <span>{{ t('business.chat.trace.status') }}</span>
          <span>{{ statusText(selected.item.status) }}</span>
          <template v-if="selected.item.durationMs">
            <span>{{ t('business.chat.trace.duration') }}</span>
            <span>{{ selected.item.durationMs }}ms</span>
          </template>
        </div>
        <div v-if="selected.item.args" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.args') }}</div>
          <pre class="trace-text">{{ toolArgsText(selected.item.args) }}</pre>
        </div>
        <div v-if="selected.item.result || isToolKind(selected.item.kind)" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.result') }}</div>
          <pre class="trace-text" :class="{ 'is-error': selected.item.error || selected.item.status === 'error' }">{{ textOrEmpty(selected.item.result) }}</pre>
        </div>
        <div v-if="selected.item.details" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.details') }}</div>
          <pre class="trace-text">{{ toolArgsText(selected.item.details) }}</pre>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.trace {
  display: flex;
  gap: 12px;
  height: 100%;
  min-height: 0;
  /* 窄屏保留双栏结构：由外层横向滚动查看，避免内容挤压变形 */
  min-width: 720px;
}

/* 左侧轨迹树 */
.trace-side {
  width: 320px;
  flex-shrink: 0;
  overflow: auto;
  border-right: 1px solid var(--el-border-color-lighter);
  padding-right: 10px;
}

.trace-node {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  font-size: 13px;
}

.trace-icon {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.trace-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trace-tail {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--el-text-color-placeholder);
  font-size: 12px;
}

.trace-status.success,
.trace-status.completed {
  color: var(--el-color-success);
}

.trace-status.error,
.trace-status.failed,
.trace-status.truncated,
.trace-status.aborted {
  color: var(--el-color-danger);
}

.trace-status.running {
  color: var(--el-color-primary);
}

.trace-meta {
  font-variant-numeric: tabular-nums;
}

/* 右侧详情 */
.trace-detail {
  flex: 1;
  min-width: 0;
  overflow: auto;
  padding-left: 2px;
}

.trace-empty {
  color: var(--el-text-color-placeholder);
  font-size: 13px;
  padding-top: 12px;
}

.trace-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  margin-bottom: 10px;
}

.trace-id {
  color: var(--el-text-color-secondary);
  font-weight: 400;
  margin-left: 4px;
}

.trace-grid {
  display: grid;
  grid-template-columns: 96px 1fr;
  row-gap: 6px;
  column-gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  margin-bottom: 10px;
  word-break: break-word;
}

.trace-grid > span:nth-child(odd) {
  color: var(--el-text-color-secondary);
}

.trace-block {
  margin-bottom: 12px;
}

.trace-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.trace-block-title {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 4px;
}

.trace-block-head .trace-block-title {
  margin-bottom: 0;
}

/* 消息正文：高度随内容自适应，由右侧详情区统一滚动，避免出现嵌套滚动条 */
.trace-text.is-content {
  max-height: none;
  overflow: visible;
}

/* Markdown 预览：与原文块保持同一容器观感 */
.trace-preview {
  padding: 8px 10px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  font-size: 13px;
}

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

  &.is-error {
    color: var(--el-color-danger);
  }
}
</style>
