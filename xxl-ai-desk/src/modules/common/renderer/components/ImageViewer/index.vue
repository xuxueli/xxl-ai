<script setup lang="ts">
/*
 * 图片放大预览：复用 ElImageViewer，按原始比例自适配到视口内的默认宽高上限。
 * @author xuxueli 2026-12-27
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElImageViewer } from 'element-plus'
import { LAYOUT } from '@modules/common/renderer/config/layout'

const props = withDefaults(
  defineProps<{
    /* 图片地址列表 */
    urlList: string[]
    /* 初始展示下标 */
    initialIndex?: number
  }>(),
  { initialIndex: 0 }
)
const emit = defineEmits<{ close: []; switch: [index: number] }>()

/* 当前展示下标（随预览内左右切换同步） */
const activeIndex = ref(props.initialIndex)
/* 已读取的图片原始尺寸缓存（切换与窗口缩放时复用，避免重复解码） */
const naturalSizes = new Map<string, { width: number; height: number }>()
/* 异步尺寸读取序号：切换图片后丢弃过期回调 */
let fitToken = 0

/* 当前预览容器（ElImageViewer 传送到 body，通过全局节点回写尺寸变量） */
function viewerEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.el-image-viewer__wrapper')
}

/* 按原始比例计算适配尺寸：小图放大、大图缩小，宽高分别不超过视口上限 */
function applyFit(url: string): void {
  const size = naturalSizes.get(url)
  const wrapper = viewerEl()
  if (!size || !wrapper || size.width <= 0 || size.height <= 0) {
    return
  }
  const maxWidth = window.innerWidth * LAYOUT.imageViewer.maxWidthRatio
  const maxHeight = window.innerHeight * LAYOUT.imageViewer.maxHeightRatio
  const scale = Math.min(maxWidth / size.width, maxHeight / size.height)
  wrapper.style.setProperty('--desk-image-viewer-width', `${Math.round(size.width * scale)}px`)
  wrapper.style.setProperty('--desk-image-viewer-height', `${Math.round(size.height * scale)}px`)
}

/* 读取当前图片原始尺寸并应用适配宽高 */
function fitCurrent(): void {
  const url = props.urlList[activeIndex.value]
  if (!url) {
    return
  }
  const token = ++fitToken
  if (naturalSizes.has(url)) {
    applyFit(url)
    return
  }
  // 新图尺寸未就绪前先清掉上一张的宽高变量，避免切换瞬间按旧比例显示
  const wrapper = viewerEl()
  wrapper?.style.removeProperty('--desk-image-viewer-width')
  wrapper?.style.removeProperty('--desk-image-viewer-height')
  const image = new Image()
  image.onload = () => {
    naturalSizes.set(url, { width: image.naturalWidth, height: image.naturalHeight })
    // 回调前已切换或关闭预览则不再写入
    if (token === fitToken) {
      applyFit(url)
    }
  }
  image.src = url
}

/* 预览内左右切换：同步下标并按新图重新适配 */
function onSwitch(index: number): void {
  activeIndex.value = index
  fitCurrent()
  emit('switch', index)
}

/* 关闭预览：透传关闭事件 */
function onClose(): void {
  emit('close')
}

/* 视口尺寸变化时按当前图重新适配 */
function onResize(): void {
  fitCurrent()
}

onMounted(() => {
  // 等待 Teleport 节点挂载完成后再读取容器
  void nextTick(fitCurrent)
  window.addEventListener('resize', onResize)
})

onBeforeUnmount(() => {
  fitToken += 1
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <ElImageViewer
    :url-list="urlList"
    :initial-index="initialIndex"
    hide-on-click-modal
    teleported
    @switch="onSwitch"
    @close="onClose"
  />
</template>
