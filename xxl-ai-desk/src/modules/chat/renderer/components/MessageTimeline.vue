<script setup lang="ts">
/*
 * 助手消息执行过程时间线：按发生顺序渲染 思考 → 工具 → 正文，并展示生成中与耗时状态。
 * @author xuxueli 2026-10-25
 */
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import { MarkdownBlock } from '@modules/common/renderer/components'
import ThinkingTicker from '@modules/chat/renderer/components/ThinkingTicker.vue'
import { toolArgsText, toolView } from '@modules/chat/renderer/composables/useToolView'
import { stepTitle } from '@modules/chat/renderer/config/stepView'
import { useNow } from '@modules/chat/renderer/composables/useNow'
import { t } from '@modules/common/renderer/i18n'
import { formatDuration } from '@modules/chat/renderer/utils/format'
import { useChatStore } from '@modules/chat/renderer/store'
import type { ToolCallState, UiMessage } from '@modules/chat/renderer/types'

const props = defineProps<{
  message: UiMessage
  baseDir?: string
  active?: boolean
  sessionId: number
}>()

const chat = useChatStore()

/* 相对图片基准目录：由会话面板传入所属项目根目录 */
const baseDir = computed(() => props.baseDir ?? '')

/* 生成中：共享秒级时钟，实时刷新耗时展示；非激活会话暂停计时 */
const now = useNow(() => props.active !== false && Boolean(props.message.pending))

/* 当前展开的步骤（思考 / 工具共用一个槽位）：同一轮只展开一个，避免长过程把对话撑高 */
const openStep = ref('')

/* 步骤标识：思考按片段下标、工具按调用 id，二者共用一个展开槽位 */
function stepKey(kind: 'thinking' | 'tool', key: number | string): string {
  return `${kind}:${key}`
}

/* 截断提示：正文保留时在正文下方展示系统说明，避免信息缺失 */
const truncatedNotice = computed(() =>
  props.message.status === 'truncated' ? props.message.record?.error ?? '' : ''
)

/* 最后一个过程片段下标：完成后用于把分隔线放在过程明细与答复正文之间 */
const lastProcessIndex = computed(() => {
  const parts = props.message.parts
  for (let index = parts.length - 1; index >= 0; index--) {
    const part = parts[index]
    if (part.type !== 'text' || part.processOnly) {
      return index
    }
  }
  return -1
})

/* 最后一个片段下标（用于判断是否处于流式跟随的尾段） */
const lastIndex = computed(() => props.message.parts.length - 1)

/* 轮次耗时：按「秒 / 分秒」展示，与折叠摘要文案保持一致（不足 1 秒也按 0 秒计） */
function formatTurnDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  if (totalSeconds < 60) {
    return t('chat.turnDurationSec', [totalSeconds])
  }
  return t('chat.turnDurationMinSec', [Math.floor(totalSeconds / 60), totalSeconds % 60])
}

/* 运行中文案：实时展示本轮已用耗时（尾部带跳动省略号）；不足 1 秒按 1 秒计，避免起始显示 0 秒误导用户 */
const pendingLabel = computed(() => {
  const { startedAt } = props.message
  if (!startedAt) {
    return t('chat.turnRunningNoTime')
  }
  return t('chat.turnRunning', [formatTurnDuration(Math.max(1000, now.value - startedAt))])
})

/* 本轮总耗时（仅流式轮次有时间戳，重载后不展示） */
const turnDuration = computed(() => {
  const { startedAt, endedAt } = props.message
  if (!startedAt || !endedAt) {
    return ''
  }
  return formatTurnDuration(endedAt - startedAt)
})

/*
 * 是否存在执行过程片段（思考/工具）；仅正文的轮次无需折叠。
 * 进入会话只加载正文，事件尚未加载时先提供展开入口，点击后异步补载步骤数据。
 */
const hasProcess = computed(() => {
  if (props.message.processLoaded === false) {
    return !props.message.pending
  }
  return props.message.parts.some((part) => part.type !== 'text' || part.processOnly)
})

/* 完成后过程明细是否展开（默认折叠，仅保留最终答复） */
const processOpen = ref(false)

/* 过程明细可见性：生成中始终平铺，完成后按展开态决定 */
const processVisible = computed(
  () => props.message.pending || !hasProcess.value || processOpen.value
)

/* 轮次完成摘要：按落库状态区分已完成 / 已中断 / 已失败 / 已截断，并带本轮耗时 */
const turnSummary = computed(() => {
  const duration = turnDuration.value
  const status = props.message.status
  if (status === 'aborted') {
    return duration ? t('chat.turnAborted', [duration]) : t('chat.turnAbortedNoTime')
  }
  if (status === 'error') {
    return duration ? t('chat.turnFailed', [duration]) : t('chat.turnFailedNoTime')
  }
  if (status === 'truncated') {
    return duration ? t('chat.turnTruncated', [duration]) : t('chat.turnTruncatedNoTime')
  }
  /* 流式失败尚未回读落库状态时，按 error 标记先展示失败，避免短暂显示「已完成」 */
  if (!status && props.message.error) {
    return duration ? t('chat.turnFailed', [duration]) : t('chat.turnFailedNoTime')
  }
  return duration ? t('chat.turnDone', [duration]) : t('chat.turnDoneNoTime')
})

/* 切换过程明细的展开/收起：首次展开时异步加载该条消息的步骤事件 */
async function toggleProcess(): Promise<void> {
  if (props.message.processLoading) {
    return
  }
  if (!processOpen.value && props.message.processLoaded === false) {
    await chat.loadMessageEvents(props.sessionId, props.message.id)
    /* 加载失败保持收起，避免展开空白过程区 */
    if (props.message.processLoaded === false) {
      return
    }
  }
  processOpen.value = !processOpen.value
  /* 过程展开时，已展开的思考区同步吸底 */
  if (processOpen.value && openStep.value.startsWith('thinking:')) {
    const index = Number(openStep.value.slice('thinking:'.length))
    void nextTick(() => scrollThinkingToBottom(index))
  }
}

/* 是否最后一段（用于流式尾段的错误态标记） */
function isLastPart(index: number): boolean {
  return index === lastIndex.value
}

/* 思考区展开态：默认收起；同一轮仅允许展开一个步骤 */
function thinkingExpanded(index: number): boolean {
  return openStep.value === stepKey('thinking', index)
}

/* 切换指定思考片段：展开时自动收起其它步骤，再次点击收起自身；展开即吸底并恢复跟随 */
function toggleThinking(index: number): void {
  const key = stepKey('thinking', index)
  const opening = openStep.value !== key
  openStep.value = opening ? key : ''
  if (opening) {
    void nextTick(() => scrollThinkingToBottom(index))
  }
}

/* 思考正文容器：索引 → 元素（生成中吸底用） */
const thinkingBodies = new Map<number, HTMLElement>()
/* 思考区是否跟随底部：用户上翻后暂停跟随，回到底部附近恢复 */
const thinkingSticky = new Map<number, boolean>()

/* 思考区吸底：展开后让用户直接看到最新内容 */
function scrollThinkingToBottom(index: number): void {
  const el = thinkingBodies.get(index)
  if (!el) {
    return
  }
  el.scrollTop = el.scrollHeight
  thinkingSticky.set(index, true)
}

/* 登记思考正文容器（v-for 中 ref 需用函数形式）；卸载时清理跟随态避免重建后错位 */
function bindThinkingBody(index: number, el: Element | ComponentPublicInstance | null): void {
  if (el instanceof HTMLElement) {
    thinkingBodies.set(index, el)
  } else {
    thinkingBodies.delete(index)
    thinkingSticky.delete(index)
  }
}

/* 用户滚动思考区：据距底距离决定是否继续跟随 */
function onThinkingScroll(index: number, event: Event): void {
  const el = event.target as HTMLElement
  thinkingSticky.set(index, el.scrollHeight - el.scrollTop - el.clientHeight < 24)
}

/* 生成中思考区吸底：内容增长时始终展示最新一行（用户上翻查看时不打扰） */
watch(
  () => {
    const part = props.message.parts[lastIndex.value]
    /* 以「片段时间/下标 + 长度」作为触发键：新片段替换旧片段时也能重新吸底 */
    return props.message.pending && part?.type === 'thinking'
      ? `${lastIndex.value}:${part.text.length}`
      : ''
  },
  () => {
    const index = lastIndex.value
    if (!thinkingExpanded(index) || thinkingSticky.get(index) === false) {
      return
    }
    const el = thinkingBodies.get(index)
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  },
  { flush: 'post' }
)

/* 工具卡片展开态：默认收起；与思考共用同一展开槽位，展开即折叠其它步骤 */
function toolExpanded(tool: ToolCallState): boolean {
  return openStep.value === stepKey('tool', tool.id)
}

/* 切换指定工具卡片：再次点击收起自身 */
function toggleTool(tool: ToolCallState): void {
  const key = stepKey('tool', tool.id)
  openStep.value = openStep.value === key ? '' : key
}

/* 工具耗时：优先使用运行时上报的 durationMs（落库后仍可展示），否则按时间戳计算 */
function toolDuration(tool: ToolCallState): string {
  if (typeof tool.durationMs === 'number' && tool.durationMs >= 0) {
    return formatDuration(tool.durationMs)
  }
  if (!tool.startedAt) {
    return ''
  }
  const end = tool.endedAt ?? now.value
  return formatDuration(end - tool.startedAt)
}

/* 工具结构化结果：格式化 JSON，供展开查看 */
function toolDetailsText(tool: ToolCallState): string {
  if (tool.details === undefined || tool.details === null) {
    return ''
  }
  try {
    const value = JSON.stringify(tool.details, null, 2)
    return value === '{}' ? '' : (value ?? '')
  } catch {
    return String(tool.details)
  }
}
</script>

<template>
  <div class="timeline">
    <!-- 轮次完成：过程明细折叠为摘要行；有过程时可点击展开查看思考与工具调用 -->
    <div
      v-if="!message.pending"
      class="turn-summary-row"
      :class="{ 'with-divider': !hasProcess || !processOpen }"
    >
      <button v-if="hasProcess" class="turn-summary" :disabled="message.processLoading" @click="toggleProcess">
        <span>{{ turnSummary }}</span>
        <el-icon v-if="message.processLoading" class="spin"><Loading /></el-icon>
        <el-icon v-else class="step-chevron" :class="{ open: processOpen }">
          <ArrowDown />
        </el-icon>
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
          <span class="step-label">
            {{ stepTitle('thinking') }}
          </span>
          <el-icon class="step-chevron" :class="{ open: thinkingExpanded(index) }">
            <ArrowDown />
          </el-icon>
          <!-- 思考进行中：标题右侧单行跑马灯，滚动展示最近的思考内容 -->
          <ThinkingTicker
            v-if="message.pending && isLastPart(index) && part.text.trim()"
            :text="part.text"
          />
        </button>
        <div
          v-if="thinkingExpanded(index)"
          :ref="(el) => bindThinkingBody(index, el)"
          class="thinking-body"
          @scroll="onThinkingScroll(index, $event)"
        >{{ part.text }}</div>
      </div>

      <!-- 工具调用片段 -->
      <div
        v-else-if="part.type === 'tool' && processVisible"
        class="step step-tool"
        :class="part.tool.status"
      >
        <button class="step-head" @click="toggleTool(part.tool)">
          <el-icon class="step-icon"><component :is="toolView(part.tool).icon" /></el-icon>
          <span class="step-label">{{ toolView(part.tool).title }}</span>
          <span v-if="toolView(part.tool).detail" class="tool-detail">
            {{ toolView(part.tool).detail }}
          </span>
          <span class="tool-state">
            <el-icon v-if="part.tool.status === 'running'" class="spin"><Loading /></el-icon>
            <el-icon v-else-if="part.tool.status === 'error'"><CircleClose /></el-icon>
            <el-icon v-else><CircleCheck /></el-icon>
          </span>
          <span v-if="toolDuration(part.tool)" class="step-time">{{ toolDuration(part.tool) }}</span>
          <el-icon class="step-chevron" :class="{ open: toolExpanded(part.tool) }">
            <ArrowDown />
          </el-icon>
        </button>
        <div v-if="toolExpanded(part.tool)" class="tool-body">
          <div v-if="toolArgsText(part.tool.args)" class="tool-block">
            <div class="tool-block-title">{{ t('chat.toolArgs') }}</div>
            <pre class="tool-pre">{{ toolArgsText(part.tool.args) }}</pre>
          </div>
          <div class="tool-block">
            <div class="tool-block-title">{{ t('chat.toolResult') }}</div>
            <pre class="tool-pre" :class="{ 'is-error': part.tool.status === 'error' }">{{ part.tool.result || t('chat.toolNoOutput') }}</pre>
          </div>
          <div v-if="toolDetailsText(part.tool)" class="tool-block">
            <div class="tool-block-title">{{ t('chat.toolDetails') }}</div>
            <pre class="tool-pre">{{ toolDetailsText(part.tool) }}</pre>
          </div>
        </div>
      </div>

      <!-- 正文片段：独立渲染块按内容缓存，仅该片段变化时重新解析与消毒 -->
      <MarkdownBlock
        v-else-if="part.type === 'text' && (!part.processOnly || processVisible)"
        class="step step-text"
        :class="{ 'is-error': part.error || (message.error && isLastPart(index)), 'is-retry': part.retry }"
        :content="part.text"
        :base-dir="baseDir"
      />

      <!-- 分隔线：展开时放在最后一段过程明细之后、答复正文之前，而不是摘要行下面 -->
      <div
        v-if="!message.pending && processOpen && index === lastProcessIndex && index < lastIndex"
        class="process-divider"
      />
    </template>

    <!-- 截断提示：说明本轮未完整结束 -->
    <div v-if="!message.pending && truncatedNotice" class="turn-notice">{{ truncatedNotice }}</div>

    <!-- 生成中：尾部常驻活动指示，明确「仍在运行」，避免看似卡住 -->
    <div v-if="message.pending" class="generating">
      <span class="generating-label">{{ pendingLabel }}</span>
      <span class="generating-dots"><span></span><span></span><span></span></span>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* --- 执行过程时间线：思考/工具为「过程」，正文为「答复」，按发生顺序排列 --- */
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
  border-bottom: 1px solid var(--desk-border);
}

/* 过程明细与答复正文的分隔线：只在过程展开且后面还有正文时出现 */
.process-divider {
  height: 1px;
  margin: 6px 0 12px;
  background: var(--desk-border);
}

.turn-summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px 2px 0;
  border: none;
  background: transparent;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-base);
  cursor: pointer;
  user-select: none;
}

.turn-summary:not(.is-static):hover {
  color: var(--desk-text-secondary);
}

/* 无执行过程时摘要仅作完成提示，不提供展开交互 */
.turn-summary.is-static {
  cursor: default;
}

/* 过程节点（思考/工具）：左侧竖线 + 可点击标题行 */
.step-thinking,
.step-tool {
  padding-left: 12px;
}

.step-thinking::before,
.step-tool::before {
  content: '';
  position: absolute;
  left: 2px;
  top: 4px;
  bottom: 4px;
  width: 2px;
  border-radius: var(--desk-radius-xs);
  background: var(--desk-border);
}

/* 运行中的过程节点：竖线与图标使用主色，强化「正在干活」的感知 */
.step-thinking.active::before,
.step-tool.running::before {
  background: var(--desk-primary);
}

.step-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 3px 4px 3px 0;
  border: none;
  background: transparent;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  text-align: left;
  cursor: pointer;
  user-select: none;
}

.step-head:hover {
  color: var(--desk-text);
}

.step-icon {
  flex-shrink: 0;
  font-size: var(--desk-icon-sm);
  color: var(--desk-text-tertiary);
}

.step-thinking.active .step-icon {
  color: var(--desk-primary);
}

.step-label {
  flex-shrink: 0;
  font-weight: 500;
}

.step-tool .tool-detail {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--desk-text-tertiary);
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-xs);
}

.tool-state {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  margin-left: auto;
  font-size: var(--desk-font-sm);
}

.step-tool.done .tool-state {
  color: var(--desk-success);
}

.step-tool.error .tool-state {
  color: var(--desk-danger);
}

.step-tool.running .tool-state {
  color: var(--desk-primary);
}

.step-time {
  flex-shrink: 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-variant-numeric: tabular-nums;
}

.step-chevron {
  flex-shrink: 0;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.step-chevron.open {
  transform: rotate(180deg);
}

/* 思考正文：弱化的斜体，展示模型推理过程；超长时区内滚动，避免整页被撑高 */
.thinking-body {
  margin: 2px 0 6px;
  padding-left: 2px;
  max-height: min(480px, 55vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: var(--desk-font-sm);
  line-height: 1.75;
  color: var(--desk-text-tertiary);
  white-space: pre-wrap;
  word-break: break-word;
}

/* 工具展开区：参数与结果分块展示 */
.tool-body {
  margin: 4px 0 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tool-block-title {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  margin-bottom: 4px;
}

.tool-pre {
  margin: 0;
  padding: 10px 12px;
  max-height: 320px;
  overflow: auto;
  background: var(--desk-code-bg);
  border: 1px solid var(--desk-code-border);
  border-radius: var(--desk-radius-md);
  font-family: var(--desk-font-mono);
  font-size: var(--desk-font-sm);
  line-height: 1.65;
  color: var(--desk-code-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.tool-pre.is-error {
  color: var(--desk-danger);
}

/* 正文答复：与过程区分，正常字号与颜色 */
.step-text {
  font-size: var(--desk-font-base);
}

/* 异常 / 重试备注：仅用危险色 / 警告色文字，不做块状装饰 */
.markdown-body.is-error {
  color: var(--desk-danger);
}

.markdown-body.is-error :deep(p) {
  color: var(--desk-danger);
}

.markdown-body.is-retry {
  color: var(--desk-warning);
}

/* 截断等轮次提示：正文后的弱化说明 */
.turn-notice {
  font-size: var(--desk-font-sm);
  line-height: 1.6;
  color: var(--desk-text-tertiary);
}

/* 生成中的尾部活动指示：小三点 + 文案，常驻直至本轮结束 */
.generating {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
}

.generating-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 12px;
}

.generating-dots span {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  animation: waiting-scroll 1.2s infinite ease-in-out;
}

.generating-dots span:nth-child(2) {
  animation-delay: 0.2s;
}

.generating-dots span:nth-child(3) {
  animation-delay: 0.4s;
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
