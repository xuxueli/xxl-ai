<!--
  ThinkingTicker（思考跑马灯）
  在「正在思考」右侧单行滚动展示最近的思考内容：只取文本尾部，流式追加时位置保持连续。
-->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/** 展示的尾部字符数 */
const TAIL_CHARS = 120
/** 滚动速度（像素 / 秒） */
const SCROLL_SPEED = 26

const props = defineProps<{ text: string }>()

const viewRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)

let loopWidth = 0
let offset = 0
let frame = 0
let lastTime = 0
let observer: ResizeObserver | null = null

/** 单行文本：换行与连续空白压成单空格，超长只保留尾部 */
const content = computed(() => {
  const line = props.text.replace(/\s+/g, ' ').trim()
  return line.length <= TAIL_CHARS ? line : `…${line.slice(-TAIL_CHARS)}`
})

function apply() {
  if (trackRef.value) trackRef.value.style.transform = `translate3d(${-offset}px, 0, 0)`
}

/** 测量循环宽度：文本放得下时不滚动 */
function measure() {
  const view = viewRef.value
  const first = trackRef.value?.children[0] as HTMLElement | undefined
  const second = trackRef.value?.children[1] as HTMLElement | undefined
  if (!view || !first || !second) {
    loopWidth = 0
    return
  }
  if (first.offsetWidth <= view.clientWidth) {
    loopWidth = 0
    offset = 0
    apply()
    return
  }
  loopWidth = second.offsetLeft - first.offsetLeft
  if (offset >= loopWidth) {
    offset = 0
    apply()
  }
}

/** 逐帧推进偏移：与内容更新解耦，流式追加时保持连续 */
function tick(time: number) {
  frame = requestAnimationFrame(tick)
  const delta = lastTime > 0 ? Math.min(time - lastTime, 64) : 0
  lastTime = time
  if (loopWidth <= 0 || delta === 0) return
  offset += (delta * SCROLL_SPEED) / 1000
  if (offset >= loopWidth) offset -= loopWidth
  apply()
}

/** 减少动态效果：静态展示尾部文本 */
function motionReduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

onMounted(() => {
  void nextTick(() => {
    measure()
    if (!motionReduced()) frame = requestAnimationFrame(tick)
    if (viewRef.value) {
      observer = new ResizeObserver(measure)
      observer.observe(viewRef.value)
    }
  })
})

onBeforeUnmount(() => {
  if (frame) cancelAnimationFrame(frame)
  observer?.disconnect()
})

watch(content, () => {
  void nextTick(measure)
})
</script>

<template>
  <span ref="viewRef" class="thinking-ticker" aria-hidden="true">
    <span ref="trackRef" class="thinking-ticker-track">
      <span class="thinking-ticker-text">{{ content }}</span>
      <span class="thinking-ticker-text">{{ content }}</span>
    </span>
  </span>
</template>

<style scoped>
.thinking-ticker {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  overflow: hidden;
  padding-left: 8px;
  color: var(--chat-text-tertiary);
  font-size: var(--chat-font-xs);
  font-weight: 400;
  mask-image: linear-gradient(90deg, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%);
}

.thinking-ticker-track {
  display: inline-flex;
  flex-shrink: 0;
  gap: 48px;
  white-space: nowrap;
  will-change: transform;
}

.thinking-ticker-text {
  flex-shrink: 0;
}
</style>
