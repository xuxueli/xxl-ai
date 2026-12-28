/**
 * useMarkdownBlockHydrator - Markdown 自定义块挂载器
 *
 * v-html 渲染出的自定义块占位元素无法直接声明 Vue 组件，统一在容器更新后
 * 按占位属性挂载全局注册表中的组件，并在 v-html 重建或视图卸载时回收旧实例。
 *
 * @author codingboy 2026-12-28
 */
import { createVNode, render as renderVNode } from 'vue'
import {
  getMarkdownBlocks,
  MARKDOWN_BLOCK_FALLBACK_CLASS,
  MARKDOWN_BLOCK_LANGUAGE_ATTR,
  MARKDOWN_BLOCK_PENDING_ATTR,
  MARKDOWN_BLOCK_TYPE_ATTR
} from '@/utils/markdownBlocks'

/**
 * 创建自定义块挂载器（动态读取全局插件注册表，支持运行时插拔）
 */
export function useMarkdownBlockHydrator() {
  /* 已挂载的占位元素集合：v-html 重建后据此回收旧组件实例 */
  const mounted = new Set<HTMLElement>()

  /**
   * 挂载容器内新增的自定义块，并回收已被 v-html 替换掉的旧实例
   * @param container Markdown 渲染容器
   */
  function hydrate(container: HTMLElement | null): void {
    if (!container) {
      return
    }
    /* 回收已被替换的组件：触发其 onBeforeUnmount 以清理内部实例与监听 */
    mounted.forEach((element) => {
      if (!element.isConnected || !container.contains(element)) {
        renderVNode(null, element)
        mounted.delete(element)
      }
    })
    /* 每次挂载读取最新注册表：动态注册/注销插件后无需重启挂载器 */
    const blocksByType = new Map(getMarkdownBlocks().map((block) => [block.type.toLowerCase(), block]))
    const elements = container.querySelectorAll<HTMLElement>(`[${MARKDOWN_BLOCK_TYPE_ATTR}]`)
    elements.forEach((element) => {
      if (mounted.has(element)) {
        return
      }
      const type = (element.getAttribute(MARKDOWN_BLOCK_TYPE_ATTR) ?? '').toLowerCase()
      const block = blocksByType.get(type)
      if (!block) {
        return
      }
      /* 源码存放在兜底节点文本中：多行内容不受属性值净化影响 */
      const fallback = element.querySelector(`.${MARKDOWN_BLOCK_FALLBACK_CLASS}`)
      const props = {
        source: fallback?.textContent ?? '',
        pending: element.getAttribute(MARKDOWN_BLOCK_PENDING_ATTR) === 'true',
        language: element.getAttribute(MARKDOWN_BLOCK_LANGUAGE_ATTR) ?? ''
      }
      /* 清空占位兜底内容后再挂载，避免残留节点影响组件根节点 */
      element.replaceChildren()
      renderVNode(createVNode(block.component, props), element)
      mounted.add(element)
    })
  }

  /* 卸载全部自定义块：视图销毁时触发组件清理逻辑 */
  function unmount(): void {
    mounted.forEach((element) => renderVNode(null, element))
    mounted.clear()
  }

  return { hydrate, unmount }
}
