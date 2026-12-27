/**
 * 对话页响应式布局：会话面板 / 工具面板开合、断点监听与移动端互斥。
 *
 * @author xxl-ai 2026-12-27
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

export function useChatPanels() {
  /** 移动端断点（与管理端布局一致） */
  const mobileMedia = window.matchMedia('(max-width: 992px)')
  /** 窄屏手机断点：低于 600px 时菜单栏与工作栏互斥，平板（600~992px）改为并排占位 */
  const narrowMedia = window.matchMedia('(max-width: 599px)')
  /** 是否移动端 */
  const isMobile = ref(mobileMedia.matches)
  /** 是否窄屏手机 */
  const isNarrow = ref(narrowMedia.matches)
  /** 左侧会话面板折叠状态（移动端初始折叠） */
  const collapsed = ref(isMobile.value)
  /** 右侧工具面板 */
  const toolPanelVisible = ref(false)

  /** 展开左侧对话面板：与工具面板互斥，先收起工具面板 */
  function openSidebar() {
    toolPanelVisible.value = false
    collapsed.value = false
  }

  /** 收起左侧对话面板 */
  function collapseSidebar() {
    collapsed.value = true
  }

  /** 折叠 / 展开左侧对话面板 */
  function togglePanel() {
    if (toolPanelVisible.value || collapsed.value) {
      openSidebar()
    } else {
      collapseSidebar()
    }
  }

  /** 移动端关闭会话面板 */
  function closeMobilePanel() {
    if (isMobile.value) collapseSidebar()
  }

  /** 展开工具面板：窄屏下与菜单栏互斥 */
  function openToolPanel() {
    if (isNarrow.value && !collapsed.value) {
      collapsed.value = true
    }
    toolPanelVisible.value = true
  }

  /** 切换右侧工具面板 */
  function toggleToolPanel() {
    if (toolPanelVisible.value) {
      toolPanelVisible.value = false
      return
    }
    openToolPanel()
  }

  /** 视口跨移动端断点：移动端折叠两侧面板，回到 PC 端展开左侧会话 */
  function handleViewportChange(event: MediaQueryListEvent) {
    isMobile.value = event.matches
    collapsed.value = event.matches
    if (event.matches) toolPanelVisible.value = false
  }

  /** 视口跨窄屏断点：两栏同时打开时收起侧栏只保留工作栏 */
  function handleNarrowChange(event: MediaQueryListEvent) {
    isNarrow.value = event.matches
    if (event.matches && toolPanelVisible.value && !collapsed.value) {
      collapsed.value = true
    }
  }

  onMounted(() => {
    mobileMedia.addEventListener('change', handleViewportChange)
    narrowMedia.addEventListener('change', handleNarrowChange)
  })

  onBeforeUnmount(() => {
    mobileMedia.removeEventListener('change', handleViewportChange)
    narrowMedia.removeEventListener('change', handleNarrowChange)
  })

  return {
    isMobile,
    collapsed,
    toolPanelVisible,
    togglePanel,
    closeMobilePanel,
    toggleToolPanel
  }
}
