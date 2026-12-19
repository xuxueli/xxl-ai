<!--
  SessionTrace（会话轨迹）
  消息 → 步骤 → 事件 三层结构：左侧树定位执行节点，右侧查看消息正文、步骤模型请求与事件明细。
-->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElTree } from 'element-plus'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import MarkdownView from './MarkdownView.vue'
import TraceText from './TraceText.vue'
import { stepIcon, stepTitle } from '../config/stepView'
import { toolArgsText, toolView } from '../composables/useToolView'
import { buildMessageSteps } from '../utils/turnSteps'
import { isToolKind } from '../types/step'
import { sessionApi } from '@/modules/business/session/api'
import type { Step, StepItem } from '../types'
import type { SessionEvent, SessionMessage } from '@/modules/business/session/types'

const props = defineProps<{
  /** 当前页消息（仅正文，执行事件展开消息节点时按需加载） */
  messages: SessionMessage[]
  /** 会话主键：按需加载消息执行事件 */
  sessionId?: number
  /** Agent 主键：管理端事件接口归属校验 */
  agentId?: number
  /** 工作区文件地址前缀：Markdown 预览中的文件卡片与聊天区一致 */
  fileLinkBase?: string
}>()

/** 轨迹节点类型：消息 / 步骤 / 事件 / 事件加载占位 */
type TraceNodeKind = 'message' | 'step' | 'item' | 'loading'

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

/** 用户展开的节点 key：树数据重建后据此恢复展开态，避免加载事件后闪开又折叠 */
const expandedKeys = ref<string[]>([])

/** 按消息缓存执行事件：有键即表示已加载，仅展开消息节点时才查询该消息的事件 */
const eventsByMessage = ref<Record<number, SessionEvent[]>>({})
/** 正在加载事件的消息（非响应式，仅做并发去重） */
const loadingEventIds = new Set<number>()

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

/** 未加载事件时的占位子节点：保留可展开入口，展开后异步加载该消息的事件 */
function loadingNode(messageId: number): TraceNode {
  return {
    key: `loading:${messageId}`,
    kind: 'loading',
    label: t('business.chat.trace.loadingEvents'),
    meta: '',
    status: ''
  }
}

/** 构建消息 → 步骤 → 事件树：助手消息按需加载事件后才生成步骤 */
const tree = computed<TraceNode[]>(() => props.messages.map((message) => {
  if (message.role !== 'assistant') {
    return messageNode(message)
  }
  const messageId = message.id ?? 0
  const events = eventsByMessage.value[messageId]
  if (events === undefined) {
    return messageNode(message, [loadingNode(messageId)])
  }
  const steps = buildMessageSteps(message, events)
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

/** 记录展开 / 收起状态 */
function setExpanded(key: string, expanded: boolean): void {
  const keys = expandedKeys.value.filter((item) => item !== key)
  if (expanded) {
    keys.push(key)
  }
  expandedKeys.value = keys
}

/** 展开消息节点：记录展开态并异步加载该消息的步骤事件 */
function onNodeExpand(node: TraceNode): void {
  setExpanded(node.key, true)
  if (node.kind !== 'message' || node.message?.role !== 'assistant' || node.message.id == null) {
    return
  }
  void loadMessageEvents(node.message.id)
}

/** 收起消息节点：同步展开态记录 */
function onNodeCollapse(node: TraceNode): void {
  setExpanded(node.key, false)
}

/** 按消息异步加载步骤事件：仅展开的消息才查询该消息的事件 */
async function loadMessageEvents(messageId: number): Promise<void> {
  const sessionId = Number(props.sessionId) || 0
  if (!sessionId || loadingEventIds.has(messageId) || eventsByMessage.value[messageId] !== undefined) {
    return
  }
  loadingEventIds.add(messageId)
  try {
    const res = await sessionApi.msgEvents(sessionId, messageId, props.agentId)
    /* 读取期间已切换会话：丢弃结果，避免旧会话事件覆盖当前轨迹 */
    if ((Number(props.sessionId) || 0) !== sessionId) {
      return
    }
    eventsByMessage.value = {
      ...eventsByMessage.value,
      [messageId]: [...(res.data ?? [])].sort((a, b) => a.id - b.id)
    }
    /* 树数据从加载占位节点切换为步骤节点后，按用户展开记录恢复展开态 */
    await nextTick()
    if (expandedKeys.value.length > 0) {
      expandedKeys.value = [...expandedKeys.value]
    }
  } catch (cause) {
    modal.msgError(t('business.chat.trace.loadEventsFailed', [(cause as Error).message]))
  } finally {
    loadingEventIds.delete(messageId)
  }
}

/** 清理已不在当前页的事件缓存（分页切换 / 刷新） */
watch(() => props.messages, (items) => {
  const valid = new Set<number>()
  for (const item of items) {
    if (item.id != null) valid.add(item.id)
  }
  const next: Record<number, SessionEvent[]> = {}
  for (const [key, records] of Object.entries(eventsByMessage.value)) {
    const messageId = Number(key)
    if (valid.has(messageId)) next[messageId] = records
  }
  eventsByMessage.value = next
})

/** 切换会话：清空按消息缓存的事件与展开态 */
watch(() => props.sessionId, () => {
  eventsByMessage.value = {}
  expandedKeys.value = []
})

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

/** 请求 / 响应展示文本：标题栏字数与文本块共用同一份格式化结果 */
const requestText = computed(() => toolArgsText(telemetry.value?.request))
const responseText = computed(() => toolArgsText(telemetry.value?.response))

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

/** 选中节点：加载占位节点只用于触发加载，不进入详情 */
function onNodeClick(node: TraceNode) {
  if (node.kind === 'loading') return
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
        :default-expanded-keys="expandedKeys"
        :auto-expand-parent="false"
        :expand-on-click-node="false"
        highlight-current
        @node-click="onNodeClick"
        @node-expand="onNodeExpand"
        @node-collapse="onNodeCollapse"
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
          <TraceText v-if="contentMode === 'text'" :text="textOrEmpty(selected.message.content)" content />
          <div v-else class="trace-preview">
            <MarkdownView :content="selected.message.content" :file-link-base="fileLinkBase" />
          </div>
        </div>
        <div v-if="selected.message.error" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.error') }}</div>
          <TraceText :text="selected.message.error" error />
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
            <div class="trace-block-head">
              <div class="trace-block-title">{{ t('business.chat.trace.request') }}</div>
              <span class="trace-block-meta">{{ t('business.chat.trace.contentChars', [requestText.length]) }}</span>
            </div>
            <TraceText :text="requestText" />
          </div>
          <div v-if="telemetry.response" class="trace-block">
            <div class="trace-block-head">
              <div class="trace-block-title">{{ t('business.chat.trace.response') }}</div>
              <span class="trace-block-meta">{{ t('business.chat.trace.contentChars', [responseText.length]) }}</span>
            </div>
            <TraceText :text="responseText" />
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
          <TraceText :text="toolArgsText(selected.item.args)" />
        </div>
        <div v-if="selected.item.result || isToolKind(selected.item.kind)" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.result') }}</div>
          <TraceText :text="textOrEmpty(selected.item.result)" :error="Boolean(selected.item.error || selected.item.status === 'error')" />
        </div>
        <div v-if="selected.item.details" class="trace-block">
          <div class="trace-block-title">{{ t('business.chat.trace.details') }}</div>
          <TraceText :text="toolArgsText(selected.item.details)" />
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

/* 标题栏右侧字数：与标题同基线、使用弱化色 */
.trace-block-meta {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  font-variant-numeric: tabular-nums;
}

/* Markdown 预览：与原文块保持同一容器观感 */
.trace-preview {
  padding: 8px 10px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  font-size: 13px;
}

/* 展开 / 折叠不做动画，避免操作迟滞 */
.trace-side :deep(.el-tree-node__expand-icon),
.trace-side :deep(.el-collapse-transition-enter-active),
.trace-side :deep(.el-collapse-transition-leave-active) {
  transition: none !important;
}
</style>
