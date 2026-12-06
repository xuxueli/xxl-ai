<!--
  MessageTimeline（助手消息执行过程）
  按发生顺序渲染 思考 → 工具 → 正文，并展示轮次状态（运行中 / 已完成 / 已中断 / 已失败）与耗时。
-->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import { t } from '@/i18n'
import MarkdownView from './MarkdownView.vue'
import ThinkingTicker from './ThinkingTicker.vue'
import { useNow } from '../composables/useNow'
import { toolArgsText, toolView } from '../composables/useToolView'
import { stepTitle } from '../config/stepView'
import type { ChatMessage, ToolCallState } from '../types'

const props = defineProps<{
  message: ChatMessage
  fileLinkBase?: string
  /** 管理端明细：助手正文默认折叠，点击「查看正文」展开 */
  collapsibleAnswer?: boolean
}>()

/** 管理端正文展开态 */
const answerOpen = ref(false)

/** 生成中：共享秒级时钟，实时刷新耗时展示 */
const now = useNow(() => Boolean(props.message.pending))

/** 当前展开的步骤（思考 / 工具共用一个槽位），避免长过程把对话撑高 */
const openStep = ref('')

/** 步骤标识：思考按片段下标、工具按调用 id */
function stepKey(kind: 'thinking' | 'tool', key: number | string): string {
  return `${kind}:${key}`
}

/** 最后一个非正文片段下标：完成后用于把分隔线放在过程明细与答复正文之间 */
const lastProcessIndex = computed(() => {
  const parts = props.message.parts
  for (let index = parts.length - 1; index >= 0; index--) {
    const part = parts[index]
    /* 最终失败提示属于消息自身内容，不计入过程明细 */
    if (part.type === 'notice' && part.scope === 'final') continue
    if (part.type !== 'answer' || part.processOnly) return index
  }
  return -1
})

/** 最后一个片段下标（流式尾段判断） */
const lastIndex = computed(() => props.message.parts.length - 1)

/** 时长文案：按「秒 / 分秒」展示，与折叠摘要文案保持一致 */
function formatSeconds(totalSeconds: number): string {
  if (totalSeconds < 60) {
    return t('business.chat.turnDurationSec', [totalSeconds])
  }
  return t('business.chat.turnDurationMinSec', [Math.floor(totalSeconds / 60), totalSeconds % 60])
}

/** 轮次耗时：四舍五入到秒 */
function formatTurnDuration(ms: number): string {
  return formatSeconds(Math.max(0, Math.round(ms / 1000)))
}

/** 运行中文案：实时展示本轮已用耗时；不足 1 秒按 1 秒计，避免起始显示 0 秒误导用户 */
const pendingLabel = computed(() => {
  const { startedAt } = props.message
  if (!startedAt) return t('business.chat.turnRunningNoTime')
  return t('business.chat.turnRunning', [formatSeconds(Math.max(1, Math.round((now.value - startedAt) / 1000)))])
})

/** 本轮总耗时（仅流式轮次有时间戳，重载后按消息时间推算） */
const turnDuration = computed(() => {
  const { startedAt, endedAt } = props.message
  if (!startedAt || !endedAt) return ''
  return formatTurnDuration(endedAt - startedAt)
})

/** 是否存在执行过程片段（思考/工具/过程正文/过程提示）；仅最终正文与最终失败提示无需折叠 */
const hasProcess = computed(() =>
  props.message.parts.some(
    (part) =>
      (part.type !== 'answer' || part.processOnly) &&
      !(part.type === 'notice' && part.scope === 'final')
  )
)

/** 是否存在正文 */
const hasAnswer = computed(() =>
  props.message.parts.some((part) => part.type === 'answer' && !part.processOnly)
)



/** 完成后过程明细是否展开（默认折叠，仅保留最终答复） */
const processOpen = ref(false)

/** 过程明细可见性：生成中始终平铺，完成后按展开态决定 */
const processVisible = computed(() => props.message.pending || !hasProcess.value || processOpen.value)

/** 轮次摘要文案前缀：管理端使用「耗时」文案 */
const turnSummaryScope = computed(() => (props.collapsibleAnswer ? 'business.session' : 'business.chat'))

/** 轮次完成摘要：按落库状态区分已完成 / 已中断 / 已失败 / 已截断，并带本轮耗时 */
const turnSummary = computed(() => {
  const duration = turnDuration.value
  const status = props.message.status
  const scope = turnSummaryScope.value
  if (status === 'aborted') {
    return duration ? t(`${scope}.turnAborted`, [duration]) : t(`${scope}.turnAbortedNoTime`)
  }
  if (status === 'truncated') {
    return duration ? t(`${scope}.turnTruncated`, [duration]) : t(`${scope}.turnTruncatedNoTime`)
  }
  if (status === 'error' || props.message.failed) {
    return duration ? t(`${scope}.turnFailed`, [duration]) : t(`${scope}.turnFailedNoTime`)
  }
  return duration ? t(`${scope}.turnDone`, [duration]) : t(`${scope}.turnDoneNoTime`)
})

/** 切换过程明细的展开/收起 */
function toggleProcess() {
  processOpen.value = !processOpen.value
  /* 过程展开时，已展开的思考区同步吸底 */
  if (processOpen.value) {
    void nextTick(scrollOpenThinking)
  }
}

/** 是否最后一段（用于流式尾段的活动标记） */
function isLastPart(index: number): boolean {
  return index === lastIndex.value
}

/** 思考区展开态：默认收起；同一轮仅允许展开一个步骤 */
function thinkingExpanded(index: number): boolean {
  return openStep.value === stepKey('thinking', index)
}

/** 切换指定思考片段：展开时自动收起其它步骤 */
function toggleThinking(index: number) {
  const key = stepKey('thinking', index)
  const opening = openStep.value !== key
  openStep.value = opening ? key : ''
  /* 展开完成态思考：渲染后直接吸底 */
  if (opening) {
    void nextTick(() => scrollThinkingToBottom(index))
  }
}

/** 思考正文容器：索引 → 元素（生成中吸底用） */
const thinkingBodies = new Map<number, HTMLElement>()
/** 思考区是否跟随底部：用户上翻后暂停跟随 */
const thinkingSticky = new Map<number, boolean>()

/** 登记思考正文容器（v-for 中 ref 需用函数形式） */
function bindThinkingBody(index: number, el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLElement) thinkingBodies.set(index, el)
  else thinkingBodies.delete(index)
}

/** 用户滚动思考区：据距底距离决定是否继续跟随 */
function onThinkingScroll(index: number, event: Event) {
  const el = event.target as HTMLElement
  thinkingSticky.set(index, el.scrollHeight - el.scrollTop - el.clientHeight < 24)
}

/** 思考区吸底：展开后让用户直接看到最新内容 */
function scrollThinkingToBottom(index: number) {
  const el = thinkingBodies.get(index)
  if (!el) return
  el.scrollTop = el.scrollHeight
  thinkingSticky.set(index, true)
}

/** 过程展开时，同步滚动当前已展开的思考区 */
function scrollOpenThinking() {
  const [kind, key] = openStep.value.split(':')
  if (kind !== 'thinking') return
  const index = Number(key)
  if (Number.isFinite(index)) scrollThinkingToBottom(index)
}

/** 生成中思考区吸底：内容增长时始终展示最新一行（用户上翻时不打扰） */
watch(
  () => {
    const part = props.message.parts[lastIndex.value]
    return props.message.pending && part?.type === 'thinking' ? `${lastIndex.value}:${part.text.length}` : ''
  },
  () => {
    const index = lastIndex.value
    if (!thinkingExpanded(index) || thinkingSticky.get(index) === false) return
    const el = thinkingBodies.get(index)
    if (el) el.scrollTop = el.scrollHeight
  },
  { flush: 'post' }
)

/** 工具卡片展开态：与思考共用同一展开槽位 */
function toolExpanded(tool: ToolCallState): boolean {
  return openStep.value === stepKey('tool', tool.id)
}

/** 切换指定工具卡片 */
function toggleTool(tool: ToolCallState) {
  const key = stepKey('tool', tool.id)
  openStep.value = openStep.value === key ? '' : key
}

/** 步骤耗时：1 秒以下用毫秒，以上用秒（保留一位小数） */
function formatStepDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

/** 工具耗时文案 */
function toolDuration(tool: ToolCallState): string {
  if (typeof tool.durationMs !== 'number' || tool.durationMs < 0) return ''
  return formatStepDuration(tool.durationMs)
}
</script>

<template>
  <div class="timeline">
    <!-- 轮次完成：过程明细折叠为摘要行；有过程时可点击展开 -->
    <div v-if="!message.pending" class="turn-summary-row" :class="{ 'with-divider': !hasProcess || !processOpen }">
      <button v-if="hasProcess" class="turn-summary" @click="toggleProcess">
        <span>{{ turnSummary }}</span>
        <el-icon class="step-chevron" :class="{ open: processOpen }"><ArrowDown /></el-icon>
      </button>
      <span v-else class="turn-summary is-static">{{ turnSummary }}</span>
    </div>

    <template v-for="(part, index) in message.parts" :key="index">
      <!-- 思考片段 -->
      <div
        v-if="part.type === 'thinking' && processVisible"
        class="step step-thinking"
        :class="{ active: message.pending && isLastPart(index) }"
      >
        <button class="step-head" @click="toggleThinking(index)">
          <el-icon class="step-icon">
            <Loading v-if="message.pending && isLastPart(index)" class="spin" />
            <Cpu v-else />
          </el-icon>
          <span class="step-label">{{ stepTitle('thinking') }}</span>
          <el-icon class="step-chevron" :class="{ open: thinkingExpanded(index) }"><ArrowDown /></el-icon>
          <!-- 思考进行中：标题右侧单行跑马灯，滚动展示最近的思考内容 -->
          <ThinkingTicker v-if="message.pending && isLastPart(index) && part.text.trim()" :text="part.text" />
        </button>
        <div
          v-show="thinkingExpanded(index)"
          :ref="(el) => bindThinkingBody(index, el)"
          class="thinking-body"
          @scroll="onThinkingScroll(index, $event)"
        >{{ part.text }}</div>
      </div>

      <!-- 工具调用片段 -->
      <div v-else-if="part.type === 'tool' && processVisible" class="step step-tool" :class="part.tool.status">
        <button class="step-head" @click="toggleTool(part.tool)">
          <el-icon class="step-icon"><component :is="toolView(part.tool).icon" /></el-icon>
          <span class="step-label">{{ toolView(part.tool).title }}</span>
          <span v-if="toolView(part.tool).detail" class="tool-detail">{{ toolView(part.tool).detail }}</span>
          <span class="tool-state">
            <el-icon v-if="part.tool.status === 'running'" class="spin"><Loading /></el-icon>
            <el-icon v-else-if="part.tool.status === 'error'"><CircleClose /></el-icon>
            <el-icon v-else><CircleCheck /></el-icon>
          </span>
          <span v-if="toolDuration(part.tool)" class="step-time">{{ toolDuration(part.tool) }}</span>
          <el-icon class="step-chevron" :class="{ open: toolExpanded(part.tool) }"><ArrowDown /></el-icon>
        </button>
        <div v-show="toolExpanded(part.tool)" class="tool-body">
          <div v-if="toolArgsText(part.tool.args)" class="tool-block">
            <div class="tool-block-title">{{ t('business.chat.toolArgs') }}</div>
            <pre class="tool-pre">{{ toolArgsText(part.tool.args) }}</pre>
          </div>
          <div class="tool-block">
            <div class="tool-block-title">{{ t('business.chat.toolResult') }}</div>
            <pre class="tool-pre" :class="{ 'is-error': part.tool.status === 'error' }">{{ part.tool.result || t('business.chat.toolNoOutput') }}</pre>
          </div>
          <div v-if="part.tool.details" class="tool-block">
            <div class="tool-block-title">{{ t('business.chat.toolDetails') }}</div>
            <pre class="tool-pre">{{ toolArgsText(part.tool.details) }}</pre>
          </div>
        </div>
      </div>

      <!-- 提示片段：运行提示 / 失败原因 -->
      <div
        v-else-if="part.type === 'notice' && (part.scope === 'final' || processVisible)"
        class="step step-notice"
        :class="{ 'is-error': part.error, 'is-retry': part.retry }"
      >
        <el-icon class="notice-icon">
          <RefreshRight v-if="part.retry" />
          <Warning v-else-if="part.error" />
          <InfoFilled v-else />
        </el-icon>
        <span class="notice-text">{{ part.text }}</span>
      </div>

      <!-- 正文片段：公开页直接展示；管理端在正文折叠区向下展开 -->
      <div
        v-else-if="part.type === 'answer' && !collapsibleAnswer && (!part.processOnly || processVisible)"
        class="step step-text"
        :class="{ 'is-error': message.failed && isLastPart(index) }"
      >
        <MarkdownView :content="part.text" :file-link-base="fileLinkBase" />
      </div>

      <!-- 分隔线：过程展开时放在最后一段过程明细之后、答复正文之前 -->
      <div
        v-if="!message.pending && processOpen && index === lastProcessIndex && index < lastIndex"
        class="process-divider"
      />
    </template>

    <!-- 管理端正文折叠：按钮在上，正文向下展开 -->
    <template v-if="collapsibleAnswer && hasAnswer && !message.pending">
      <button
        type="button"
        class="turn-summary answer-toggle"
        @click="answerOpen = !answerOpen"
      >
        <span>{{ answerOpen ? t('business.session.hideContent') : t('business.session.viewContent') }}</span>
        <el-icon class="step-chevron" :class="{ open: answerOpen }"><ArrowDown /></el-icon>
      </button>

      <div v-if="answerOpen" class="admin-answer">
        <template v-for="(part, index) in message.parts" :key="`answer-${index}`">
          <div
            v-if="part.type === 'answer' && !part.processOnly"
            class="step step-text"
            :class="{ 'is-error': message.failed && isLastPart(index) }"
          >
            <MarkdownView :content="part.text" :file-link-base="fileLinkBase" />
          </div>
        </template>
      </div>
    </template>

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

/* 管理端：正文折叠入口，样式复用过程摘要行 */
.answer-toggle {
  align-self: flex-start;
}

/* 管理端：正文在按钮下方展开 */
.admin-answer {
  display: flex;
  flex-direction: column;
  gap: 6px;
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

.step-text.is-error {
  color: var(--el-color-danger);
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

.step-notice {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--chat-text-tertiary);
  font-size: 13px;
  line-height: 1.6;
}

/* 失败 / 重试提示：直接红色文字展示，不做整块底色，保证信息密度 */
.step-notice.is-error,
.step-notice.is-retry {
  color: var(--el-color-danger);
}

.notice-icon {
  margin-top: 2px;
  flex: none;
}

.notice-text {
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
