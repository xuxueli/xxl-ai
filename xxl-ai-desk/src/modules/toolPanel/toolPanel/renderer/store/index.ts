/* 会话工具面板状态：按会话隔离的面板布局、终端与文件树 UI 状态 */

import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@modules/common/renderer/api'
import { createPanelActions } from '@modules/toolPanel/toolPanel/renderer/store/panel'
import { createFileExplorerActions } from '@modules/toolPanel/file/renderer'
import { createTerminalTabActions } from '@modules/toolPanel/terminal/renderer'
import { createGitPanelActions } from '@modules/toolPanel/git/renderer'
import { toolPanelStorage as storage } from '@modules/toolPanel/toolPanel/renderer/store/storage'
import { DRAFT_SESSION_KEY, STORAGE_VERSION, createState, sessionKeyOf, type ToolPanelState } from '@modules/toolPanel/toolPanel/renderer/store/state'

export { DRAFT_SESSION_KEY, sessionKeyOf } from '@modules/toolPanel/toolPanel/renderer/store/state'
export type { ToolPanelTab } from '@modules/toolPanel/toolPanel/renderer/store/state'

/* 读取本地持久化：结构非法时回落 null */
function readStored(key: string): ToolPanelState | null {
  return storage.read(key)
}

export const useToolPanelStore = defineStore('toolPanel', () => {
  /* 会话 key → 工具面板状态 */
  const slices = ref<Record<string, ToolPanelState>>({})

  /* 按 key 调度持久化：只写发生变更的会话，避免每次操作遍历全部会话状态 */
  function persist(key: string): void {
    if (slices.value[key]) {
      storage.schedule(key, () => slices.value[key])
    }
  }

  /*
   * 取或创建某会话的工具面板状态（优先读取本地持久化）。
   * 必须回读 slices.value 拿到响应式代理：直接返回新建的原始对象会让上层
   * 计算属性 / 渲染失去依赖追踪，面板状态变更后界面不更新。
   */
  function ensure(key: string): ToolPanelState {
    if (!slices.value[key]) {
      slices.value[key] = readStored(key) ?? createState()
    }
    return slices.value[key]!
  }

  /* 读取某会话的工具面板状态（不存在时创建默认值） */
  function sliceOf(key: string): ToolPanelState {
    return ensure(key)
  }

  const panelActions = createPanelActions(sliceOf, persist)
  const fileActions = createFileExplorerActions(sliceOf, persist)
  const terminalActions = createTerminalTabActions(sliceOf)
  const gitPanelActions = createGitPanelActions(sliceOf, persist)

  /* 新建会话后迁移草稿面板：草稿切片复制给真实会话，草稿切片复位 */
  function adoptDraft(sessionId: number): void {
    const key = sessionKeyOf(sessionId)
    const draft = slices.value[DRAFT_SESSION_KEY]
    if (!draft) {
      return
    }
    /* 草稿页已打开的终端：PTY 归属由草稿迁移到新会话，避免首次发送后终端丢失 */
    if (draft.terminalPanel.tabs.length > 0) {
      void api.terminal.reassign(DRAFT_SESSION_KEY, key)
    }
    slices.value[key] = {
      panel: { ...draft.panel },
      terminalPanel: { ...draft.terminalPanel, tabs: [...draft.terminalPanel.tabs] },
      fileExplorer: {
        ...draft.fileExplorer,
        expanded: { ...draft.fileExplorer.expanded }
      },
      gitSidebarWidth: draft.gitSidebarWidth,
      updateTime: Date.now(),
      version: STORAGE_VERSION
    }
    slices.value[DRAFT_SESSION_KEY] = createState()
    storage.write(DRAFT_SESSION_KEY, slices.value[DRAFT_SESSION_KEY])
    /* 迁移后的真实会话切片立即落盘，避免关闭应用前未触发任何操作导致状态丢失 */
    storage.write(key, slices.value[key])
  }

  /* 删除会话工具面板：清理内存与本地持久化 */
  function remove(sessionId: number): void {
    const key = sessionKeyOf(sessionId)
    delete slices.value[key]
    storage.remove(key)
  }

  /* 清理已失效会话的面板状态（应用启动时按会话列表校准） */
  function cleanup(validSessionIds: number[]): void {
    const valid = new Set([...validSessionIds.map((id) => String(id)), DRAFT_SESSION_KEY])
    for (const key of Object.keys(slices.value)) {
      if (!valid.has(key)) {
        delete slices.value[key]
        storage.remove(key)
      }
    }
    storage.cleanup([...valid])
  }

  return {
    ensure,
    sliceOf,
    ...panelActions,
    ...fileActions,
    ...terminalActions,
    ...gitPanelActions,
    adoptDraft,
    cleanup,
    remove
  }
})
