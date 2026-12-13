/* 会话级浏览器状态：标签页列表、激活项，以及浏览器视图锚点（供壳级宿主层定位） */

import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { createSessionScopedStorage } from '@modules/common/renderer/utils/sessionScopedStorage'
import { SESSION_STORAGE_PREFIXES } from '@modules/common/renderer/config/storageKeys'

/* 浏览器标签页 */
export interface BrowserTab {
  /* 标签页 ID */
  id: string
  /* 地址栏输入 |
   */
  input: string
  /* 当前页面地址 */
  currentUrl: string
  /* 页面标题 */
  title: string
  /* 是否加载中 */
  loading: boolean
  /* 是否已打开过页面 */
  hasPage: boolean
  /* 是否可后退 */
  canBack: boolean
  /* 是否可前进 */
  canForward: boolean
  /* 是否已静音（运行时状态） */
  muted: boolean
  /* 缩放比例，1 表示 100%（运行时状态） */
  zoom: number
  /* 页内查找：匹配总数（运行时状态） */
  findMatches: number
  /* 页内查找：当前匹配序号（运行时状态） */
  findActive: number
}

/* 单个会话的浏览器状态 */
export interface BrowserSessionState {
  /* 标签页列表 */
  tabs: BrowserTab[]
  /* 当前激活标签页 ID */
  activeId: string
  /* 最近使用时间（warm 宿主淘汰用） */
  lastUsed: number
}

/* 标签页自增序号：跨会话唯一 */
let tabSeq = 0

/* 持久化键前缀与结构版本（仅保存标签页与地址，运行时状态不落盘） */
const STORAGE_VERSION = 1

/* 新建标签页状态（url 非空时直接导航） */
export function createBrowserTab(url = ''): BrowserTab {
  return {
    id: `tab-${++tabSeq}`,
    input: url,
    currentUrl: '',
    title: '',
    loading: false,
    hasPage: Boolean(url),
    canBack: false,
    canForward: false,
    muted: false,
    zoom: 1,
    findMatches: 0,
    findActive: 0
  }
}

/* 浏览器标签页持久化：仅保存标签与地址，运行时状态不落盘 */
const storage = createSessionScopedStorage<BrowserSessionState>({
  prefix: SESSION_STORAGE_PREFIXES.browser,
  version: STORAGE_VERSION,
  toStored: (state) => ({
    version: STORAGE_VERSION,
    /* 仅保存标签与地址：加载、前进后退、静音、缩放与查找结果均为运行时状态 */
    tabs: state.tabs.map((tab) => ({
      id: tab.id,
      input: tab.input,
      currentUrl: tab.currentUrl,
      title: tab.title,
      hasPage: tab.hasPage
    })),
    activeId: state.activeId
  }),
  fromStored: (raw) => {
    const parsed = raw as { tabs?: BrowserTab[]; activeId?: string }
    if (!Array.isArray(parsed.tabs)) {
      return null
    }
    const tabs: BrowserTab[] = []
    const idMap = new Map<string, string>()
    for (const tab of parsed.tabs) {
      if (!tab || typeof tab.id !== 'string' || typeof tab.input !== 'string') {
        continue
      }
      const id = `tab-${++tabSeq}`
      idMap.set(tab.id, id)
      tabs.push({
        id,
        input: tab.input,
        currentUrl: typeof tab.currentUrl === 'string' ? tab.currentUrl : '',
        title: typeof tab.title === 'string' ? tab.title : '',
        loading: false,
        hasPage: tab.hasPage === true,
        canBack: false,
        canForward: false,
        muted: false,
        zoom: 1,
        findMatches: 0,
        findActive: 0
      })
    }
    if (tabs.length === 0) {
      return null
    }
    const restoredActive = parsed.activeId ? idMap.get(parsed.activeId) : undefined
    return {
      tabs,
      activeId: restoredActive ?? tabs[0].id,
      lastUsed: Date.now()
    }
  }
})

/* 读取本地持久化标签页：结构非法时回落空 */
function readStoredTabs(sessionId: string): BrowserSessionState | null {
  return storage.read(sessionId)
}

/* 浏览器视图锚点：工具面板中浏览器内容区在视口中的位置 */
export interface BrowserAnchor {
  top: number
  left: number
  width: number
  height: number
}

export const useBrowserSessionStore = defineStore('browserSession', () => {
  /* 会话 ID → 浏览器状态 */
  const sessions = ref<Record<string, BrowserSessionState>>({})
  /* 浏览器视图锚点（由 BrowserPanel 上报） */
  const anchor = ref<BrowserAnchor | null>(null)

  /* 状态变更后按会话防抖持久化（仅保存标签与地址） */
  watch(
    sessions,
    () => {
      for (const sessionId of Object.keys(sessions.value)) {
        storage.schedule(sessionId, () => sessions.value[sessionId])
      }
    },
    { deep: true }
  )

  /*
   * 取或创建某会话的浏览器状态（优先恢复本地持久化标签页）。
   *  - 必须回读 sessions.value 拿到响应式代理：
   *  - 直接返回新建的原始对象会让上层计算属性 / 渲染失去依赖追踪，标签与地址变更后界面不更新。
   */
  function ensure(sessionId: string): BrowserSessionState {
    if (!sessions.value[sessionId]) {
      const tab = createBrowserTab()
      sessions.value[sessionId] =
        readStoredTabs(sessionId) ?? { tabs: [tab], activeId: tab.id, lastUsed: Date.now() }
    }
    const state = sessions.value[sessionId]!
    if (!state.tabs.some((tab) => tab.id === state.activeId)) {
      state.activeId = state.tabs[state.tabs.length - 1]?.id ?? ''
    }
    return state
  }

  /* 读取某会话的浏览器状态（不存在时创建） */
  function sliceOf(sessionId: string): BrowserSessionState {
    return ensure(sessionId)
  }

  /* 更新最近使用时间 */
  function touch(sessionId: string): void {
    ensure(sessionId).lastUsed = Date.now()
  }

  /* 设置浏览器视图锚点（null 表示当前不可见） */
  function setAnchor(value: BrowserAnchor | null): void {
    anchor.value = value
  }

  /* 删除会话浏览器状态与持久化 */
  function remove(sessionId: string): void {
    delete sessions.value[sessionId]
    storage.remove(sessionId)
  }

  /* 清理已删除会话的标签页持久化 */
  function cleanup(validSessionIds: string[]): void {
    storage.cleanup(validSessionIds)
  }

  return { sessions, anchor, ensure, sliceOf, touch, setAnchor, remove, cleanup }
})
