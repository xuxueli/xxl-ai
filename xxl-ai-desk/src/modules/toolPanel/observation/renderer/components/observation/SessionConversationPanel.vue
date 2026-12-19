<script setup lang="ts">
/*
 * 会话轨迹：消息 → 步骤 → 事件 三层结构。
 *   - 用户输入、助手响应各是一条消息，按消息 ID 正序分页展示；
 *   - 助手消息下按“一次模型请求 + 工具”展示步骤；
 *   - 步骤下平铺单个事件，不再嵌套；事件按类型展示不同内容。
 * @author xuxueli 2026-12-05
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import { formatLocaleDateTime } from '@modules/common/renderer/utils/format'
import { buildMessageSteps, stepDetail, stepIcon, stepTitle } from '@modules/chat/renderer'
import ObservationText from '@modules/toolPanel/observation/renderer/components/observation/ObservationText.vue'
import type { Step, StepItem, StepStatus, StoredMessage, StoredMessageEvent } from '@modules/chat/shared'

const props = defineProps<{
  sessionId: string
  active?: boolean
}>()

type TreeNodeKind = 'message' | 'step' | 'event' | 'loading'

interface TreeNode {
  key: string
  kind: TreeNodeKind
  label: string
  meta: string
  message?: StoredMessage
  step?: Step
  item?: StepItem
  children?: TreeNode[]
}

const messages = ref<StoredMessage[]>([])
/* 按消息缓存步骤事件：只有展开消息时才查询该消息的事件 */
const eventsByMessage = ref<Record<number, StoredMessageEvent[]>>({})
/* 已加载事件的消息集合 */
const eventsLoaded = ref<Record<number, boolean>>({})
/* 正在加载事件的消息（非响应式，仅做并发去重） */
const loadingEventIds = new Set<number>()
const loading = ref(false)
const error = ref('')
const selectedKey = ref('')
/* 用户展开的节点：轮询重建后据此恢复，默认折叠 */
const expandedKeys = ref<string[]>([])
/* 分页：按消息 ID 正序，每页固定 20 条 */
const PAGE_SIZE = 20
const page = ref(1)
const total = ref(0)
let timer: ReturnType<typeof setInterval> | undefined

/* JSON 美化 */
function prettyJson(value: string | undefined): string {
  if (!value) {
    return ''
  }
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

/* 任意值美化 */
function prettyValue(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? ''
  } catch {
    return String(value)
  }
}

/* Tokens 属性 */
function tokenEntries(value: unknown): Array<{ label: string; value: string }> {
  const record = (value ?? {}) as Record<string, unknown>
  const fields: Array<[string, string]> = [
    ['input', 'toolPanel.observation.tokenInput'],
    ['output', 'toolPanel.observation.tokenOutput'],
    ['reasoning', 'toolPanel.observation.tokenReasoning'],
    ['cacheRead', 'toolPanel.observation.tokenCacheRead'],
    ['cacheWrite', 'toolPanel.observation.tokenCacheWrite'],
    ['total', 'toolPanel.observation.tokenTotal']
  ]
  return fields
    .filter(([key]) => Number.isFinite(Number(record[key])))
    .map(([key, labelKey]) => ({ label: t(labelKey), value: String(Number(record[key])) }))
}

/* 上下文分项属性 */
function breakdownEntries(value: unknown): Array<{ label: string; value: string }> {
  const record = (value ?? {}) as Record<string, unknown>
  const fields: Array<[string, string]> = [
    ['systemTokens', 'toolPanel.observation.contextSystem'],
    ['toolTokens', 'toolPanel.observation.contextTool'],
    ['messageTokens', 'toolPanel.observation.contextMessage']
  ]
  return fields
    .filter(([key]) => Number.isFinite(Number(record[key])))
    .map(([key, labelKey]) => ({ label: t(labelKey), value: String(Number(record[key])) }))
}

/* 状态文案 */
function statusText(status: StepStatus): string {
  switch (status) {
    case 'running':
      return t('toolPanel.observation.statusRunning')
    case 'success':
      return t('toolPanel.observation.statusSuccess')
    case 'aborted':
      return t('toolPanel.observation.statusAborted')
    case 'skipped':
      return t('toolPanel.observation.statusSkipped')
    case 'denied':
      return t('toolPanel.observation.statusDenied')
    default:
      return t('toolPanel.observation.statusError')
  }
}

/* 状态图标：与右侧耗时并列展示 */
function statusIcon(status: string): string {
  switch (status) {
    case 'running':
      return 'Loading'
    case 'error':
    case 'aborted':
      return 'CircleClose'
    case 'skipped':
    case 'denied':
      return 'WarningFilled'
    default:
      return 'CircleCheck'
  }
}

/* 节点状态：消息 / 步骤 / 事件 */
function nodeStatus(node: TreeNode): string {
  if (node.kind === 'message') {
    return node.message?.status ?? ''
  }
  if (node.kind === 'step') {
    return node.step?.status ?? ''
  }
  return node.item?.status ?? ''
}

/* 右侧尾栏：消息与事件展示状态 / 耗时；步骤展示状态与模型请求耗时 */
function showTail(node: TreeNode): boolean {
  if (node.kind === 'loading') {
    return false
  }
  if (node.kind === 'step') {
    return true
  }
  if (node.kind === 'message') {
    return node.message?.role === 'assistant'
  }
  return true
}

/* 文本预览 */
function preview(text: string): string {
  const value = text.replace(/\s+/g, ' ').trim()
  return value.length > 42 ? `${value.slice(0, 42)}…` : value
}

/* 消息耗时：助手消息按轮次起止时间计算 */
function messageDuration(message: StoredMessage): string {
  const start = Date.parse(message.startedAt)
  const end = Date.parse(message.endedAt)
  if (!start || !end || end <= start) {
    return ''
  }
  return `${end - start}ms`
}

/* 消息节点 */
function messageNode(message: StoredMessage, children?: TreeNode[]): TreeNode {
  const role = message.role === 'user' ? t('toolPanel.observation.userMessage') : t('toolPanel.observation.assistantMessage')
  return {
    key: `m:${message.id}`,
    kind: 'message',
    label: `#${message.id} ${role} · ${preview(message.content) || t('toolPanel.observation.emptyContent')}`,
    /* 只有助手消息展示耗时，用户消息不展示右侧内容 */
    meta: message.role === 'assistant' ? messageDuration(message) : '',
    message,
    children
  }
}

/* 事件节点：单个事件平铺，不再嵌套；标题与参数摘要复用聊天区口径 */
function eventNode(step: Step, item: StepItem): TreeNode {
  const title = stepTitle(item.kind)
  const detail =
    item.toolName || item.source
      ? stepDetail(item.kind, (item.args ?? {}) as Record<string, unknown>, item.toolLabel)
      : ''
  return {
    key: `e:${item.id}`,
    kind: 'event',
    label: detail ? `${title} ${detail}` : title,
    meta: item.durationMs ? `${item.durationMs}ms` : '',
    step,
    item
  }
}

/* 未加载事件时的占位子节点：保留可展开入口，展开后异步加载该消息的事件 */
function loadingNode(messageId: number): TreeNode {
  return {
    key: `loading:${messageId}`,
    kind: 'loading',
    label: t('toolPanel.observation.loading'),
    meta: ''
  }
}

/* 构建消息 / 步骤 / 事件树：助手消息按需加载事件后才生成步骤 */
function buildTree(items: StoredMessage[]): TreeNode[] {
  const roots: TreeNode[] = []
  for (const message of items) {
    if (message.role !== 'assistant') {
      roots.push(messageNode(message))
      continue
    }
    const stepNodes: TreeNode[] = eventsLoaded.value[message.id]
      ? buildMessageSteps(message, eventsByMessage.value[message.id] ?? []).map((step) => ({
          key: `s:${step.id}`,
          kind: 'step',
          label: t('toolPanel.observation.stepLabel', [step.stepNo]),
          meta: step.durationMs ? `${step.durationMs}ms` : '',
          step,
          children: step.items.map((item) => eventNode(step, item))
        }))
      : [loadingNode(message.id)]
    roots.push(messageNode(message, stepNodes))
  }
  return roots
}

const tree = computed(() => buildTree(messages.value))

/* 查找选中节点 */
function findNode(nodes: TreeNode[], key: string): TreeNode | null {
  for (const node of nodes) {
    if (node.key === key) {
      return node
    }
    const child = node.children ? findNode(node.children, key) : null
    if (child) {
      return child
    }
  }
  return null
}

const selected = computed(() => findNode(tree.value, selectedKey.value))

/* 所有节点均可选中：点击整行只更新右侧详情，展开 / 折叠由左侧箭头负责 */
function onNodeClick(node: TreeNode): void {
  /* 占位节点只用于触发加载，不进入详情 */
  if (node.kind === 'loading') {
    return
  }
  selectedKey.value = node.key
}

/* 记录展开 / 收起状态 */
function setExpanded(key: string, expanded: boolean): void {
  const keys = expandedKeys.value.filter((item) => item !== key)
  if (expanded) {
    keys.push(key)
  }
  expandedKeys.value = keys
}

/* 展开消息节点：异步加载（或刷新）该消息的步骤事件 */
function onNodeExpand(node: TreeNode): void {
  setExpanded(node.key, true)
  if (node.kind !== 'message' || node.message?.role !== 'assistant') {
    return
  }
  void loadMessageEvents(node.message.id, true, true)
}

/* 收起消息节点：不再参与轮询刷新 */
function onNodeCollapse(node: TreeNode): void {
  setExpanded(node.key, false)
}

/* 按消息异步加载步骤事件：仅展开的消息才查询该消息的事件 */
async function loadMessageEvents(messageId: number, refresh: boolean, notify: boolean): Promise<void> {
  const sessionId = Number(props.sessionId) || 0
  if (!sessionId || loadingEventIds.has(messageId)) {
    return
  }
  if (!refresh && eventsLoaded.value[messageId]) {
    return
  }
  loadingEventIds.add(messageId)
  try {
    const rows = await api.session.messageEvents(sessionId, messageId)
    /* 读取期间已切换会话：丢弃结果，避免旧会话事件覆盖当前轨迹 */
    if ((Number(props.sessionId) || 0) !== sessionId) {
      return
    }
    eventsByMessage.value[messageId] = [...rows].sort((a, b) => a.id - b.id)
    eventsLoaded.value[messageId] = true
    await nextTick()
    if (expandedKeys.value.length > 0) {
      expandedKeys.value = [...expandedKeys.value]
    }
  } catch (cause) {
    if (notify) {
      ElMessage.error(t('toolPanel.observation.loadEventsFailed', [(cause as Error).message]))
    }
  } finally {
    loadingEventIds.delete(messageId)
  }
}

/* 清理已不在当前页的事件缓存 */
function pruneEventCache(items: StoredMessage[]): void {
  const valid = new Set(items.map((item) => item.id))
  const nextEvents: Record<number, StoredMessageEvent[]> = {}
  const nextLoaded: Record<number, boolean> = {}
  for (const [key, records] of Object.entries(eventsByMessage.value)) {
    const messageId = Number(key)
    if (valid.has(messageId)) {
      nextEvents[messageId] = records
    }
  }
  for (const [key, loaded] of Object.entries(eventsLoaded.value)) {
    const messageId = Number(key)
    if (valid.has(messageId) && loaded) {
      nextLoaded[messageId] = true
    }
  }
  eventsByMessage.value = nextEvents
  eventsLoaded.value = nextLoaded
}

/* 读取消息分页：轮询只取正文，已展开消息的事件按需刷新 */
async function load(): Promise<void> {
  if (!props.active) {
    return
  }
  const sessionId = Number(props.sessionId) || 0
  if (!sessionId) {
    messages.value = []
    eventsByMessage.value = {}
    eventsLoaded.value = {}
    total.value = 0
    return
  }
  try {
    const result = await api.session.conversationMessages({
      sessionId,
      page: page.value,
      pageSize: PAGE_SIZE
    })
    /* 渲染顺序固定按 ID 升序（从小到大），不依赖分页返回顺序 */
    messages.value = [...result.messages].sort((a, b) => a.id - b.id)
    total.value = result.total
    page.value = result.page
    error.value = ''
    pruneEventCache(messages.value)
    /* 轮询刷新当前展开消息的事件，折叠消息不查询 */
    const expandedIds = new Set(expandedKeys.value)
    const expandedMessages = messages.value.filter(
      (item) => item.role === 'assistant' && expandedIds.has(`m:${item.id}`)
    )
    await Promise.all(
      expandedMessages.map((item) => loadMessageEvents(item.id, true, false))
    )
    /* 轮询会重建树节点：按用户展开记录重新展开，默认保持折叠 */
    await nextTick()
    if (expandedKeys.value.length > 0) {
      expandedKeys.value = [...expandedKeys.value]
    }
    if (!findNode(tree.value, selectedKey.value)) {
      /* 默认选中本页最后一条消息，便于查看当前页最新进展 */
      selectedKey.value = tree.value.at(-1)?.key ?? ''
    }
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    loading.value = false
  }
}

/* 切换分页 */
function onPageChange(next: number): void {
  if (next === page.value) {
    return
  }
  page.value = next
  loading.value = true
  void load()
}

/* 激活时加载并轮询，隐藏时停止 */
function startPolling(): void {
  stopPolling()
  timer = setInterval(() => {
    void load()
  }, 3000)
}

function stopPolling(): void {
  if (timer) {
    clearInterval(timer)
    timer = undefined
  }
}

watch(
  () => [props.sessionId, props.active] as const,
  ([, active]) => {
    selectedKey.value = ''
    expandedKeys.value = []
    page.value = 1
    total.value = 0
    messages.value = []
    eventsByMessage.value = {}
    eventsLoaded.value = {}
    loadingEventIds.clear()
    if (active) {
      loading.value = true
      void load()
      startPolling()
    } else {
      stopPolling()
    }
  },
  { immediate: true }
)

onBeforeUnmount(stopPolling)

/* 当前选中消息 / 步骤 / 事件 */
const selectedMessage = computed(() => selected.value?.message ?? null)
const selectedStep = computed(() => (selected.value?.kind === 'step' ? selected.value.step ?? null : null))
const selectedItem = computed(() => selected.value?.item ?? null)

/* 模型请求信息属于步骤：只在步骤详情展示一次，事件详情不再重复 */
const telemetry = computed(() => selectedStep.value?.telemetry ?? null)
const requestText = computed(() => prettyJson(telemetry.value?.request))
const responseText = computed(() => prettyJson(telemetry.value?.response))

/* 有值的属性才展示 */
const telemetryTokens = computed(() => tokenEntries(telemetry.value?.tokens))
const telemetryBreakdown = computed(() => breakdownEntries(telemetry.value?.contextBreakdown))
const hasTelemetry = computed(() => {
  const value = telemetry.value
  if (!value) {
    return false
  }
  return Boolean(
    value.modelId ||
      value.httpStatus ||
      value.contextWindow ||
      value.request ||
      value.response ||
      telemetryTokens.value.length > 0 ||
      telemetryBreakdown.value.length > 0
  )
})
</script>

<template>
  <div class="conversation-panel">
    <div v-if="loading" class="conversation-empty">{{ t('toolPanel.observation.loading') }}</div>
    <div v-else-if="error" class="conversation-empty">{{ error }}</div>
    <div v-else-if="tree.length === 0" class="conversation-empty">
      {{ t('toolPanel.observation.empty') }}
    </div>
    <template v-else>
      <div class="conversation-side">
        <div class="conversation-tree">
          <el-tree
            :data="tree"
            node-key="key"
            :current-node-key="selectedKey"
            :default-expanded-keys="expandedKeys"
            :auto-expand-parent="false"
            highlight-current
            :expand-on-click-node="false"
            @node-click="onNodeClick"
            @node-expand="onNodeExpand"
            @node-collapse="onNodeCollapse"
          >
            <template #default="{ data }">
              <span class="tree-node">
                <el-icon v-if="data.kind === 'event'" class="tree-icon">
                  <component :is="stepIcon(data.item.kind)" />
                </el-icon>
                <span class="tree-label" :title="data.label">{{ data.label }}</span>
                <span v-if="showTail(data) && (nodeStatus(data) || data.meta)" class="tree-tail">
                  <el-icon
                    v-if="nodeStatus(data)"
                    class="tree-status"
                    :class="nodeStatus(data)"
                  >
                    <component :is="statusIcon(nodeStatus(data))" />
                  </el-icon>
                  <span v-if="data.meta" class="tree-meta">{{ data.meta }}</span>
                </span>
              </span>
            </template>
          </el-tree>
        </div>
        <div v-if="total > PAGE_SIZE" class="conversation-pager">
          <el-pagination
            small
            background
            layout="prev, pager, next"
            :page-size="PAGE_SIZE"
            :total="total"
            :current-page="page"
            @current-change="onPageChange"
          />
        </div>
      </div>

      <div class="conversation-detail">
        <div v-if="!selected" class="conversation-empty">
          {{ t('toolPanel.observation.selectNode') }}
        </div>

        <template v-else-if="selectedMessage">
          <div class="detail-head">
            <span class="detail-title">{{ t('toolPanel.observation.messageDetail') }}</span>
            <span class="detail-id">#{{ selectedMessage.id }}</span>
          </div>
          <div class="detail-grid">
            <span>{{ t('toolPanel.observation.role') }}</span>
            <span>{{ selectedMessage.role }}</span>
            <span>{{ t('toolPanel.observation.status') }}</span>
            <span>{{ selectedMessage.status || '—' }}</span>
            <span>{{ t('toolPanel.observation.startedAt') }}</span>
            <span>{{ selectedMessage.startedAt ? formatLocaleDateTime(selectedMessage.startedAt) : '—' }}</span>
            <span>{{ t('toolPanel.observation.endedAt') }}</span>
            <span>{{ selectedMessage.endedAt ? formatLocaleDateTime(selectedMessage.endedAt) : '—' }}</span>
          </div>
          <div class="detail-block">
            <div class="detail-label">{{ t('toolPanel.observation.content') }}</div>
            <ObservationText :value="selectedMessage.content || t('toolPanel.observation.emptyContent')" />
          </div>
          <div v-if="selectedMessage.error" class="detail-block">
            <div class="detail-label">{{ t('toolPanel.observation.statusError') }}</div>
            <ObservationText :value="selectedMessage.error" />
          </div>
        </template>

        <template v-else-if="selectedStep">
          <div class="detail-head">
            <span class="detail-title">{{ t('toolPanel.observation.stepLabel', [selectedStep.stepNo]) }}</span>
          </div>
          <div class="detail-grid">
            <span>{{ t('toolPanel.observation.status') }}</span>
            <span>{{ statusText(selectedStep.status) }}</span>
            <span>{{ t('toolPanel.observation.duration') }}</span>
            <span>{{ selectedStep.durationMs ? `${selectedStep.durationMs}ms` : '—' }}</span>
            <span>{{ t('toolPanel.observation.startedAt') }}</span>
            <span>{{ selectedStep.startedAt ? formatLocaleDateTime(new Date(selectedStep.startedAt).toISOString()) : '—' }}</span>
            <span>{{ t('toolPanel.observation.endedAt') }}</span>
            <span>{{ selectedStep.endedAt ? formatLocaleDateTime(new Date(selectedStep.endedAt).toISOString()) : '—' }}</span>
          </div>

          <template v-if="hasTelemetry">
            <div class="detail-label telemetry-title">{{ t('toolPanel.observation.telemetry') }}</div>
            <div v-if="telemetry?.modelId || telemetry?.httpStatus || telemetry?.contextWindow" class="detail-grid">
              <template v-if="telemetry?.modelId">
                <span>{{ t('toolPanel.observation.model') }}</span>
                <span>{{ telemetry.modelId }}</span>
              </template>
              <template v-if="telemetry?.httpStatus">
                <span>{{ t('toolPanel.observation.httpStatus') }}</span>
                <span>{{ telemetry.httpStatus }}</span>
              </template>
              <template v-if="telemetry?.contextWindow">
                <span>{{ t('toolPanel.observation.contextWindow') }}</span>
                <span>{{ telemetry.contextWindow }}</span>
              </template>
            </div>
            <div v-if="telemetry?.request" class="detail-block">
              <div class="detail-label detail-label-row">
                <span>{{ t('toolPanel.observation.request') }}</span>
                <span class="detail-length">{{ t('toolPanel.observation.contentChars', [requestText.length]) }}</span>
              </div>
              <ObservationText :value="requestText" :min-rows="6" :max-rows="40" />
            </div>
            <div v-if="telemetry?.response" class="detail-block">
              <div class="detail-label detail-label-row">
                <span>{{ t('toolPanel.observation.response') }}</span>
                <span class="detail-length">{{ t('toolPanel.observation.contentChars', [responseText.length]) }}</span>
              </div>
              <ObservationText :value="responseText" :min-rows="6" :max-rows="40" />
            </div>
            <div v-if="telemetryTokens.length" class="detail-block">
              <div class="detail-label telemetry-title">{{ t('toolPanel.observation.tokens') }}</div>
              <div class="detail-grid">
                <template v-for="entry in telemetryTokens" :key="entry.label">
                  <span>{{ entry.label }}</span>
                  <span>{{ entry.value }}</span>
                </template>
              </div>
            </div>
            <div v-if="telemetryBreakdown.length" class="detail-block">
              <div class="detail-label telemetry-title">{{ t('toolPanel.observation.contextBreakdown') }}</div>
              <div class="detail-grid">
                <template v-for="entry in telemetryBreakdown" :key="entry.label">
                  <span>{{ entry.label }}</span>
                  <span>{{ entry.value }}</span>
                </template>
              </div>
            </div>
          </template>
        </template>

        <template v-else-if="selectedItem">
          <div class="detail-head">
            <span class="detail-title">{{ stepTitle(selectedItem.kind) }}</span>
          </div>
          <div class="detail-grid">
            <span>{{ t('toolPanel.observation.status') }}</span>
            <span>{{ statusText(selectedItem.status) }}</span>
            <span>{{ t('toolPanel.observation.duration') }}</span>
            <span>{{ selectedItem.durationMs ? `${selectedItem.durationMs}ms` : '—' }}</span>
            <span>{{ t('toolPanel.observation.startedAt') }}</span>
            <span>{{ selectedItem.startedAt ? formatLocaleDateTime(new Date(selectedItem.startedAt).toISOString()) : '—' }}</span>
            <span>{{ t('toolPanel.observation.endedAt') }}</span>
            <span>{{ selectedItem.endedAt ? formatLocaleDateTime(new Date(selectedItem.endedAt).toISOString()) : '—' }}</span>
            <template v-if="selectedItem.toolName">
              <span>{{ t('toolPanel.observation.toolName') }}</span>
              <span>{{ selectedItem.toolName }}</span>
            </template>
          </div>
          <div v-if="selectedItem.args !== undefined" class="detail-block">
            <div class="detail-label">{{ t('toolPanel.observation.toolArgs') }}</div>
            <ObservationText :value="prettyValue(selectedItem.args)" />
          </div>
          <div v-if="selectedItem.result" class="detail-block">
            <div class="detail-label">{{ t('toolPanel.observation.content') }}</div>
            <ObservationText :value="selectedItem.result" />
          </div>
          <div v-if="selectedItem.details !== undefined" class="detail-block">
            <div class="detail-label">{{ t('toolPanel.observation.toolDetails') }}</div>
            <ObservationText :value="prettyValue(selectedItem.details)" />
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.conversation-panel {
  display: grid;
  grid-template-columns: minmax(0, 42%) minmax(0, 1fr);
  height: 100%;
  min-height: 0;
}

.conversation-side {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--desk-border-soft);
}

.conversation-tree {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: 4px 0;
}

/* 展开 / 折叠不做动画，避免操作迟滞 */
.conversation-tree :deep(.el-tree-node__expand-icon),
.conversation-tree :deep(.el-collapse-transition-enter-active),
.conversation-tree :deep(.el-collapse-transition-leave-active) {
  transition: none !important;
}

/* 分页条：与树共用左栏，随面板高度固定底部 */
.conversation-pager {
  display: flex;
  flex-shrink: 0;
  justify-content: center;
  padding: 6px 8px;
  border-top: 1px solid var(--desk-border-soft);
}

.conversation-pager :deep(.el-pagination) {
  --el-pagination-font-size: var(--desk-font-xs);
}

.conversation-detail {
  min-width: 0;
  overflow: auto;
  padding: 12px 14px 18px;
}

.conversation-empty {
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
}

.tree-node {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  width: 100%;
  padding-right: 8px;
}

.tree-icon {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
}

.tree-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--desk-font-sm);
}

.tree-meta {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

/* 右侧状态图标 + 耗时 */
.tree-tail {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.tree-status {
  font-size: var(--desk-font-xs);
}

.tree-status.success,
.tree-status.completed {
  color: var(--desk-success);
}

.tree-status.error,
.tree-status.aborted {
  color: var(--desk-danger);
}

.tree-status.running {
  color: var(--desk-primary);
}

.tree-status.skipped,
.tree-status.denied {
  color: var(--desk-text-tertiary);
}

.detail-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
}

.detail-title {
  font-size: var(--desk-font-md);
  font-weight: 600;
}

.detail-id {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(90px, 130px) minmax(0, 1fr);
  gap: 6px 12px;
  margin-bottom: 12px;
  font-size: var(--desk-font-sm);
}

.detail-grid > span:nth-child(odd) {
  color: var(--desk-text-tertiary);
}

.detail-grid > span:nth-child(even) {
  min-width: 0;
  overflow-wrap: anywhere;
}

.detail-block {
  margin-top: 12px;
}

.detail-label {
  margin-bottom: 6px;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
}

/* 区块标题行：左侧标题，右上角展示内容长度 */
.detail-label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.detail-length {
  color: var(--desk-text-tertiary);
  font-variant-numeric: tabular-nums;
}

.telemetry-title {
  margin-top: 16px;
  color: var(--desk-text);
  font-size: var(--desk-font-sm);
  font-weight: 600;
}
</style>
