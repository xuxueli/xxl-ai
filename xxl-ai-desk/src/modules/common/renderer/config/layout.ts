/*
 * 布局尺寸：侧栏与工具面板的默认值与边界（JS 侧唯一来源）
 * @author xuxueli 2026-10-31
 */

/* 左侧栏默认宽度：会话、笔记、工具箱保持一致 */
const SIDEBAR_DEFAULT_WIDTH = 240

/* 布局尺寸常量：与 styles/tokens.scss 中的同名 token 保持一致 */
export const LAYOUT = {
  /* 左侧常驻图标栏宽度（独立于顶栏高度） */
  railWidth: 44,
  /* 左侧子菜单栏宽度（最大宽度由会话区最小宽度动态约束） */
  sidebar: { default: SIDEBAR_DEFAULT_WIDTH, min: 150 },
  /* 右侧工具面板：默认按视口比例、最小宽度与会话区最小宽度 */
  toolPanel: { defaultRatio: 0.5, minWidth: 150, minChatWidth: 400 },
  /* Git 工具：左侧变更树默认宽度 */
  git: { defaultSidebarWidth: 240 },
  /* 文件工具：目录树默认/最小宽度与正文最小宽度 */
  fileTree: { defaultWidth: 240, minWidth: 150, contentMinWidth: 150 },
  /* 笔记应用：左侧笔记树默认/最小宽度（默认宽度与会话左侧栏一致） */
  note: {
    treeDefaultWidth: SIDEBAR_DEFAULT_WIDTH,
    treeMinWidth: 150,
    /* 工具栏低于该宽度时把低频动作收进「更多」 */
    toolbarCompactWidth: 880
  },
  /* 浏览器工具：截图舞台兜底区域（面板锚点缺失时使用） */
  browser: {
    captureStage: { top: 60, left: 60, width: 800, height: 600 }
  },
  /* 图片放大预览：按视口比例等比缩放，默认宽高上限 */
  imageViewer: { maxWidthRatio: 0.8, maxHeightRatio: 0.85 }
} as const

/* 左侧子菜单栏最大宽度：为工具面板当前宽度与会话区最小宽度预留 */
export function sidebarWidthMax(viewportWidth: number, toolWidth: number): number {
  return Math.max(
    LAYOUT.sidebar.min,
    viewportWidth - LAYOUT.railWidth - toolWidth - LAYOUT.toolPanel.minChatWidth
  )
}

/* 右侧工具面板最大宽度：保障会话区最小宽度；minWidth 为当前工具所需的最小宽度 */
export function toolPanelWidthMax(
  viewportWidth: number,
  sidebarWidth: number,
  minWidth: number = LAYOUT.toolPanel.minWidth
): number {
  return Math.max(
    minWidth,
    viewportWidth - LAYOUT.railWidth - sidebarWidth - LAYOUT.toolPanel.minChatWidth
  )
}

/* 工具面板最小宽度：文件工具展开目录树时，需同时容纳「树 + 正文」的最小宽度 */
export function toolPanelMinWidth(fileTreeVisible: boolean): number {
  return fileTreeVisible
    ? LAYOUT.fileTree.minWidth + LAYOUT.fileTree.contentMinWidth
    : LAYOUT.toolPanel.minWidth
}
