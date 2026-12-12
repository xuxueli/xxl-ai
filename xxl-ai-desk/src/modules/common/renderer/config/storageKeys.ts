/*
 * 本地存储键：渲染层 localStorage 的唯一来源，统一 `desk:{domain}:{key}` 前缀。
 * @author xuxueli 2026-12-13
 */

/* 单值存储键 */
export const STORAGE_KEYS = {
  /* 最近打开的会话 id（下次启动定位） */
  lastSessionId: 'desk:chat:last-session-id',
  /* 左侧会话栏折叠态 */
  chatSidebarCollapsed: 'desk:shell:chat-sidebar-collapsed',
  /* 左侧子菜单栏宽度 */
  sidebarWidth: 'desk:shell:panel-width',
  /* 代码编辑器主题 */
  editorTheme: 'desk:editor:theme',
  /* 笔记界面状态 */
  noteUi: 'desk:note:ui',
  /* 工具箱当前工具 */
  toolboxActiveTool: 'desk:toolbox:active-tool'
} as const

/* 会话级存储前缀：后接会话 key（真实会话 id 或草稿 key） */
export const SESSION_STORAGE_PREFIXES = {
  /* 对话 UI：草稿、附件、滚动位置 */
  chatUi: 'desk:chat:ui:',
  /* 工具面板：显隐、Tab、宽度、文件树 */
  toolPanel: 'desk:tool-panel:',
  /* 浏览器：标签页与地址 */
  browser: 'desk:browser:'
} as const
