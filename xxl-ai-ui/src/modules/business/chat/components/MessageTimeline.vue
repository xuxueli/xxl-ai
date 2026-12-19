<!--
  MessageTimeline（助手消息执行过程）
  按步骤模型渲染：过程（思考 / 工具 / 过程正文 / 提示）折叠区 + 最终正文 + 轮次状态与耗时。
-->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import { t } from '@/i18n'
import MarkdownView from './MarkdownView.vue'
import ThinkingTicker from './ThinkingTicker.vue'
import { useNow } from '../composables/useNow'
import { toolArgsText, toolView, type ToolView } from '../composables/useToolView'
import { formatSeconds } from '../utils/format'
import { stepChatVisible, stepIcon, stepTitle } from '../config/stepView'
import { isToolKind } from '../types/step'
import type { ChatMessage, StepItem } from '../types'

const props = defineProps<{
  message: ChatMessage
  fileLinkBase?: string
  /* 按需加载执行事件：展开历史过程时由父组件异步补载步骤数据 */
  loadEvents?: (message: ChatMessage) => Promise<void>
}>()

/** 生成中：共享秒级时钟，实时刷新耗时展示 */
const now = useNow(() => Boolean(props.message.pending))

/** 当前展开的过程事件（思考 / 工具共用一个槽位），避免长过程把对话撑高 */
const openItem = ref('')

/** 过程事件：最终正文之外的全部步骤内事件 */
const processItems = computed(() => {
  const items = props.message.steps
    .flatMap((step) => step.items.filter((item) => !item.final && stepChatVisible(item.kind)))
  /* 人工终止 / 传输中断 / 失败提示已作为正文或 error 字段落库，过程里不再重复展示 */
  return items.filter((item) => {
    if (item.kind === 'error') return !props.message.error
    if (item.kind !== 'notice') return true
    if (props.message.status === 'aborted' && item.result === props.message.content) return false
    if (props.message.status === 'truncated' && item.result === props.message.error) return false
    return true
  })
})

/*
 * 是否存在执行过程（思考 / 工具 / 过程正文 / 提示）；仅有最终正文时无需折叠。
 * 进入会话只加载正文，事件尚未加载时先提供展开入口，点击后异步补载步骤数据。
 */
const hasProcess = computed(() => {
  if (props.message.processLoaded === false) {
    return !props.message.pending
  }
  return processItems.value.length > 0
})

/** 工具展示视图：每次过程变化只解析一次参数，供模板重复读取 */
const toolViews = computed(() => {
  const views = new Map<string, ToolView>()
  for (const item of processItems.value) {
    if (isToolKind(item.kind)) views.set(item.id, toolView(item))
  }
  return views
})

/** 读取工具展示视图 */
function toolViewOf(item: StepItem): ToolView | undefined {
  return toolViews.value.get(item.id)
}

/** 失败 / 截断提示 */
const errorNote = computed(() => (props.message.status === 'error' || props.message.status === 'truncated')
  ? props.message.error ?? ''
  : '')

/** 成功轮次但未生成正文：给出中性说明，避免空气泡 */
const emptyAnswer = computed(() => !props.message.pending
  && props.message.status === 'success'
  && !props.message.content.trim())

/** 完成后过程明细是否展开（默认折叠，仅保留最终答复） */
const processOpen = ref(false)

/** 过程明细可见性：生成中始终平铺，完成后按展开态决定 */
const processVisible = computed(() => props.message.pending || !hasProcess.value || processOpen.value)

/** 最后一个过程事件（流式尾段活动标记 / 思考吸底） */
const lastItem = computed(() => processItems.value[processItems.value.length - 1])

/** 轮次耗时：四舍五入到秒 */
const turnDuration = computed(() => {
  const { startedAt, endedAt } = props.message
  if (!startedAt || !endedAt) return ''
  return formatSeconds(Math.max(0, Math.round((endedAt - startedAt) / 1000)))
})

/** 运行中文案：实时展示本轮已用耗时；不足 1 秒按 1 秒计，避免起始显示 0 秒误导用户 */
const pendingLabel = computed(() => {
  const { startedAt } = props.message
  if (!startedAt) return t('business.chat.turnRunningNoTime')
  return t('business.chat.turnRunning', [formatSeconds(Math.max(1, Math.round((now.value - startedAt) / 1000)))])
})

/** 轮次完成摘要：按落库状态区分已完成 / 已中断 / 已失败 / 已截断，并带本轮耗时 */
const turnSummary = computed(() => {
  const duration = turnDuration.value
  const status = props.message.status
  if (status === 'aborted') {
    return duration ? t('business.chat.turnAborted', [duration]) : t('business.chat.turnAbortedNoTime')
  }
  if (status === 'truncated') {
    return duration ? t('business.chat.turnTruncated', [duration]) : t('business.chat.turnTruncatedNoTime')
  }
  if (status === 'error') {
    return duration ? t('business.chat.turnFailed', [duration]) : t('business.chat.turnFailedNoTime')
  }
  return duration ? t('business.chat.turnDone', [duration]) : t('business.chat.turnDoneNoTime')
})

/** 切换过程明细的展开/收起：首次展开时异步加载该条消息的步骤事件 */
async function toggleProcess(): Promise<void> {
  if (props.message.processLoading) {
    return
  }
  if (!processOpen.value && props.message.processLoaded === false) {
    await props.loadEvents?.(props.message)
    /* 加载失败保持收起，避免展开空白过程区 */
    if (props.message.processLoaded === false) {
      return
    }
  }
  processOpen.value = !processOpen.value
  /* 过程展开时，已展开的思考区同步吸底 */
  if (processOpen.value) {
    void nextTick(scrollOpenThinking)
  }
}

/** 过程事件标识：思考 / 工具共用一个展开槽位 */
function itemKey(item: StepItem): string {
  return `${isToolKind(item.kind) ? 'tool' : 'thinking'}:${item.id}`
}

/** 指定过程事件是否展开 */
function itemExpanded(item: StepItem): boolean {
  return openItem.value === itemKey(item)
}

/** 切换过程事件：展开时自动收起其它事件 */
function toggleItem(item: StepItem) {
  const key = itemKey(item)
  const opening = openItem.value !== key
  openItem.value = opening ? key : ''
  if (opening && item.kind === 'thinking') {
    void nextTick(() => scrollThinkingToBottom(item.id))
  }
}

/** 思考正文容器：事件标识 → 元素（生成中吸底用） */
const thinkingBodies = new Map<string, HTMLElement>()
/** 思考区是否跟随底部：用户上翻后暂停跟随 */
const thinkingSticky = new Map<string, boolean>()

/** 登记思考正文容器（v-for 中 ref 需用函数形式） */
function bindThinkingBody(id: string, el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLElement) thinkingBodies.set(id, el)
  else thinkingBodies.delete(id)
}

/** 用户滚动思考区：据距底距离决定是否继续跟随 */
function onThinkingScroll(id: string, event: Event) {
  const el = event.target as HTMLElement
  thinkingSticky.set(id, el.scrollHeight - el.scrollTop - el.clientHeight < 24)
}

/** 思考区吸底：展开后让用户直接看到最新内容 */
function scrollThinkingToBottom(id: string) {
  const el = thinkingBodies.get(id)
  if (!el) return
  el.scrollTop = el.scrollHeight
  thinkingSticky.set(id, true)
}

/** 过程展开时，同步滚动当前已展开的思考区 */
function scrollOpenThinking() {
  if (!openItem.value.startsWith('thinking:')) return
  scrollThinkingToBottom(openItem.value.slice('thinking:'.length))
}

/** 生成中思考区吸底：内容增长时始终展示最新一行（用户上翻时不打扰） */
watch(
  () => {
    const item = lastItem.value
    return props.message.pending && item?.kind === 'thinking'
      ? `${item.id}:${item.result?.length ?? 0}`
      : ''
  },
  () => {
    const item = lastItem.value
    if (!item || item.kind !== 'thinking' || !itemExpanded(item)) return
    if (thinkingSticky.get(item.id) === false) return
    const el = thinkingBodies.get(item.id)
    if (el) el.scrollTop = el.scrollHeight
  },
  { flush: 'post' }
)

/** 过程事件是否处于生成中（思考 / 工具） */
function itemActive(item: StepItem): boolean {
  if (!props.message.pending) return false
  if (isToolKind(item.kind)) return item.status === 'running'
  return item === lastItem.value
}

/** 步骤耗时：1 秒以下用毫秒，以上用秒（保留一位小数） */
function formatStepDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

/** 工具耗时文案 */
function toolDuration(item: StepItem): string {
  if (typeof item.durationMs !== 'number' || item.durationMs < 0) return ''
  return formatStepDuration(item.durationMs)
}
</script>

<template>
  <div class="timeline">
    <!-- 轮次完成：过程明细折叠为摘要行；有过程时可点击展开 -->
    <div v-if="!message.pending" class="turn-summary-row" :class="{ 'with-divider': !hasProcess || !processOpen }">
      <button v-if="hasProcess" class="turn-summary" :disabled="message.processLoading" @click="toggleProcess">
        <span>{{ turnSummary }}</span>
        <el-icon v-if="message.processLoading" class="spin"><Loading /></el-icon>
        <el-icon v-else class="step-chevron" :class="{ open: processOpen }"><ArrowDown /></el-icon>
      </button>
      <span v-else class="turn-summary is-static">{{ turnSummary }}</span>
    </div>

    <!-- 执行过程：思考 / 工具 / 过程正文 / 提示，默认折叠 -->
    <template v-for="item in processItems" :key="item.id">
      <!-- 思考片段 -->
      <div
        v-if="item.kind === 'thinking' && processVisible"
        class="step step-thinking"
        :class="{ active: itemActive(item) }"
      >
        <button class="step-head" @click="toggleItem(item)">
          <el-icon class="step-icon">
            <Loading v-if="itemActive(item)" class="spin" />
            <component :is="stepIcon('thinking')" v-else />
          </el-icon>
          <span class="step-label">{{ stepTitle('thinking') }}</span>
          <el-icon class="step-chevron" :class="{ open: itemExpanded(item) }"><ArrowDown /></el-icon>
          <!-- 思考进行中：标题右侧单行跑马灯，滚动展示最近的思考内容 -->
          <ThinkingTicker v-if="itemActive(item) && item.result?.trim()" :text="item.result" />
        </button>
        <div
          v-show="itemExpanded(item)"
          :ref="(el) => bindThinkingBody(item.id, el)"
          class="thinking-body"
          @scroll="onThinkingScroll(item.id, $event)"
        >{{ item.result }}</div>
      </div>

      <!-- 工具调用片段 -->
      <div
        v-else-if="isToolKind(item.kind) && processVisible"
        class="step step-tool"
        :class="item.status"
      >
        <button class="step-head" @click="toggleItem(item)">
          <el-icon class="step-icon"><component :is="toolViewOf(item)?.icon" /></el-icon>
          <span class="step-label">{{ toolViewOf(item)?.title }}</span>
          <span v-if="toolViewOf(item)?.separator" class="tool-separator">{{ toolViewOf(item)?.separator }}</span>
          <span v-if="toolViewOf(item)?.detail" class="tool-detail">{{ toolViewOf(item)?.detail }}</span>
          <span class="tool-state">
            <el-icon v-if="item.status === 'running'" class="spin"><Loading /></el-icon>
            <el-icon v-else-if="item.status === 'error'"><CircleClose /></el-icon>
            <el-icon v-else><CircleCheck /></el-icon>
          </span>
          <span v-if="toolDuration(item)" class="step-time">{{ toolDuration(item) }}</span>
          <el-icon class="step-chevron" :class="{ open: itemExpanded(item) }"><ArrowDown /></el-icon>
        </button>
        <div v-show="itemExpanded(item)" class="tool-body">
          <div v-if="toolArgsText(item.args)" class="tool-block">
            <div class="tool-block-title">{{ t('business.chat.toolArgs') }}</div>
            <pre class="tool-pre">{{ toolArgsText(item.args) }}</pre>
          </div>
          <div class="tool-block">
            <div class="tool-block-title">{{ t('business.chat.toolResult') }}</div>
            <pre class="tool-pre" :class="{ 'is-error': item.status === 'error' }">{{ item.result || t('business.chat.toolNoOutput') }}</pre>
          </div>
          <div v-if="item.details" class="tool-block">
            <div class="tool-block-title">{{ t('business.chat.toolDetails') }}</div>
            <pre class="tool-pre">{{ toolArgsText(item.details) }}</pre>
          </div>
        </div>
      </div>

      <!-- 过程正文 / 提示 / 重试 / 错误：与 Desk 一致，只用文字颜色区分 -->
      <div
        v-else-if="processVisible"
        class="step step-text"
        :class="{ 'is-error': item.error, 'is-retry': item.retry }"
      >
        <MarkdownView :content="item.result || ''" :file-link-base="fileLinkBase" />
      </div>
    </template>

    <!-- 过程展开时的分隔线：过程明细与最终正文之间 -->
    <div v-if="!message.pending && processOpen && hasProcess && (message.content || errorNote || emptyAnswer)" class="process-divider" />

    <!-- 最终正文：只取消息自身内容 -->
    <div v-if="message.content" class="step step-text">
      <MarkdownView :content="message.content" :file-link-base="fileLinkBase" />
    </div>

    <!-- 失败 / 截断提示：常驻正文尾部；截断按普通文字、失败按错误色 -->
    <div v-if="errorNote" class="step step-text" :class="{ 'is-error': message.status === 'error' }">
      <MarkdownView :content="errorNote" :file-link-base="fileLinkBase" />
    </div>

    <!-- 成功但未生成正文：中性说明，过程可展开查看 -->
    <div v-else-if="emptyAnswer" class="step step-text is-muted">{{ t('business.chat.emptyReply') }}</div>

    <!-- 生成中：尾部常驻活动指示，明确「仍在运行」 -->
    <div v-if="message.pending" class="generating">
      <span class="generating-label">{{ pendingLabel }}</span>
      <span class="generating-dots"><span></span><span></span><span></span></span>
    </div>
  </div>
</template>

<style scoped>
.timeline {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.step {
  position: relative;
}

/* 轮次摘要行：折叠时底部细线区分答复正文；展开时细线移到过程明细之后 */
.turn-summary-row {
  padding-bottom: 10px;
}

.turn-summary-row.with-divider {
  border-bottom: 1px solid var(--chat-border);
}

/* 过程明细与答复正文的分隔线 */
.process-divider {
  height: 1px;
  margin: 6px 0 12px;
  background: var(--chat-border);
}

.turn-summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px 2px 0;
  border: none;
  background: transparent;
  color: var(--chat-text-tertiary);
  font-size: var(--chat-font-base);
  cursor: pointer;
  user-select: none;

  &:not(.is-static):hover {
    color: var(--chat-text-secondary);
  }

  &.is-static {
    cursor: default;
  }
}

/* 过程节点（思考/工具）：左侧竖线 + 可点击标题行 */
.step-thinking,
.step-tool {
  padding-left: 12px;

  &::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 4px;
    bottom: 4px;
    width: 2px;
    border-radius: 2px;
    background: var(--chat-border);
  }
}

/* 运行中的过程节点：竖线使用主色，强化「正在干活」的感知 */
.step-thinking.active::before,
.step-tool.running::before {
  background: var(--el-color-primary);
}

.step-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 3px 4px 3px 0;
  border: none;
  background: transparent;
  color: var(--chat-text-secondary);
  font-size: var(--chat-font-sm);
  text-align: left;
  cursor: pointer;
  user-select: none;

  &:hover {
    color: var(--chat-text);
  }
}

.step-icon {
  flex-shrink: 0;
  font-size: 14px;
  color: var(--chat-text-tertiary);
}

.step-thinking.active .step-icon {
  color: var(--el-color-primary);
}

.step-label {
  flex-shrink: 0;
  font-weight: 500;
}

/* 工具标题与摘要分隔符 */
.step-tool .tool-separator {
  flex-shrink: 0;
  color: var(--chat-text-tertiary);
}

/* 工具参数摘要 */
.step-tool .tool-detail {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--chat-text-tertiary);
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
  font-size: var(--chat-font-xs);
}

.step-tool .tool-state {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  /* 状态与耗时统一靠右：无参数摘要时也贴右边界，与有摘要的工具行对齐 */
  margin-left: auto;
  font-size: var(--chat-font-sm);
}

.step-tool.success .tool-state {
  color: var(--el-color-success);
}

.step-tool.error .tool-state {
  color: var(--el-color-danger);
}

.step-tool.running .tool-state {
  color: var(--el-color-primary);
}

.step-time {
  flex-shrink: 0;
  color: var(--chat-text-tertiary);
  font-size: var(--chat-font-xs);
  font-variant-numeric: tabular-nums;
}

/* 思考正文：弱化展示推理过程；超长时区内滚动 */
.thinking-body {
  margin: 2px 0 6px;
  padding-left: 2px;
  max-height: min(480px, 55vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: var(--chat-font-sm);
  line-height: 1.75;
  color: var(--chat-text-tertiary);
  white-space: pre-wrap;
  word-break: break-word;
}

.step-chevron {
  flex-shrink: 0;
  font-size: var(--chat-font-xs);
  color: var(--chat-text-tertiary);
  transition: transform 0.2s ease;

  &.open {
    transform: rotate(180deg);
  }
}

/* 工具展开区：参数与结果分块展示 */
.tool-body {
  margin: 4px 0 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tool-block-title {
  font-size: var(--chat-font-xs);
  color: var(--chat-text-tertiary);
  margin-bottom: 4px;
}

.tool-pre {
  margin: 0;
  padding: 10px 12px;
  max-height: 320px;
  overflow: auto;
  background: var(--chat-code-bg);
  border: 1px solid var(--chat-code-border);
  border-radius: 8px;
  font-family: 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace;
  font-size: var(--chat-font-sm);
  line-height: 1.65;
  color: var(--chat-text);
  white-space: pre-wrap;
  word-break: break-word;

  &.is-error {
    color: var(--el-color-danger);
  }
}

/* 正文答复 */
.step-text {
  font-size: var(--chat-font-base);
}

/* 提示 / 重试 / 错误：与 Desk 一致，只用文字颜色区分，不单独成行、不加图标 */
.step-text.is-error,
.step-text.is-error :deep(.markdown-content) {
  color: var(--el-color-danger);
}

.step-text.is-retry,
.step-text.is-retry :deep(.markdown-content) {
  color: var(--el-color-warning);
}

/* 空正文说明：中性文字，不按错误态展示 */
.step-text.is-muted {
  color: var(--chat-text-tertiary);
}

/* 生成中的尾部活动指示 */
.generating {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--chat-text-tertiary);
  font-size: var(--chat-font-sm);
}

.generating-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 12px;

  span {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
    animation: waiting-scroll 1.2s infinite ease-in-out;

    &:nth-child(2) {
      animation-delay: 0.2s;
    }

    &:nth-child(3) {
      animation-delay: 0.4s;
    }
  }
}

@keyframes waiting-scroll {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.25;
  }

  30% {
    transform: translateY(-4px);
    opacity: 1;
  }
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
