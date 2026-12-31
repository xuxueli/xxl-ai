/* 会话级对话 UI 状态：输入草稿、待发送附件与消息滚动位置（与工具面板状态分离） */

import { defineStore } from 'pinia'
import { ref } from 'vue'
import { createSessionScopedStorage } from '@modules/common/renderer/utils/sessionScopedStorage'
import { SESSION_STORAGE_PREFIXES } from '@modules/common/renderer/config/storageKeys'
import type { WorkspaceFile } from '@modules/common/shared/fileTypes'

/* 单个会话的对话 UI 状态 */
export interface ChatUiState {
  /* 输入框草稿 */
  draft: string
  /* 待发送附件（仅下一条消息生效） */
  attachments: WorkspaceFile[]
  /* 消息区滚动位置（null 表示尚未记录，与「停在顶部 scrollTop=0」区分） */
  scrollTop: number | null
  /* 最近更新时间 */
  updateTime: number
  /* 持久化结构版本 */
  version: number
}

/* 持久化键前缀与结构版本（新增字段可兼容旧数据，不升级版本） */
const STORAGE_VERSION = 1

/* 默认状态 */
function createState(): ChatUiState {
  return {
    draft: '',
    attachments: [],
    scrollTop: null,
    updateTime: Date.now(),
    version: STORAGE_VERSION
  }
}

/* 解析附件列表：非法项丢弃，避免旧数据 / 人工修改导致渲染异常 */
function attachmentsOf(value: unknown): WorkspaceFile[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .filter(
      (item): item is WorkspaceFile =>
        Boolean(item) &&
        typeof item.name === 'string' &&
        typeof item.path === 'string' &&
        typeof item.size === 'number' &&
        typeof item.kind === 'string'
    )
    .map((item) => ({ name: item.name, path: item.path, size: item.size, kind: item.kind }))
}

/* 会话 UI 状态持久化：统一版本校验与失效清理 */
const storage = createSessionScopedStorage<ChatUiState>({
  prefix: SESSION_STORAGE_PREFIXES.chatUi,
  version: STORAGE_VERSION,
  toStored: (state) => state,
  fromStored: (raw) => {
    const parsed = raw as Partial<ChatUiState>
    return {
      draft: typeof parsed.draft === 'string' ? parsed.draft : '',
      attachments: attachmentsOf(parsed.attachments),
      scrollTop: typeof parsed.scrollTop === 'number' && Number.isFinite(parsed.scrollTop) ? parsed.scrollTop : null,
      updateTime: Number(parsed.updateTime) || Date.now(),
      version: STORAGE_VERSION
    }
  }
})

/* 读取本地持久化 */
function readStored(sessionId: string): ChatUiState | null {
  return storage.read(sessionId)
}

export const useChatUiStore = defineStore('chatUi', () => {
  /* 会话 ID → 对话 UI 状态 */
  const slices = ref<Record<string, ChatUiState>>({})

  /* 按 key 调度持久化：只写发生变更的会话 */
  function persist(sessionId: string): void {
    if (slices.value[sessionId]) {
      storage.schedule(sessionId, () => slices.value[sessionId])
    }
  }

  /*
   * 取或创建某会话的对话 UI 状态。
   * 必须回读 slices.value 拿到响应式代理：直接返回新建的原始对象会让上层
   * 计算属性 / 渲染失去依赖追踪，输入草稿写入后界面不更新。
   */
  function ensure(sessionId: string): ChatUiState {
    if (!slices.value[sessionId]) {
      slices.value[sessionId] = readStored(sessionId) ?? createState()
    }
    return slices.value[sessionId]!
  }

  /* 读取某会话状态（不存在时创建） */
  function sliceOf(sessionId: string): ChatUiState {
    return ensure(sessionId)
  }

  /* 写入输入草稿 */
  function setDraft(sessionId: string, draft: string): void {
    sliceOf(sessionId).draft = draft
    persist(sessionId)
  }

  /* 写入待发送附件 */
  function setAttachments(sessionId: string, attachments: WorkspaceFile[]): void {
    sliceOf(sessionId).attachments = attachments
    persist(sessionId)
  }

  /* 记录消息区滚动位置 */
  function setScrollTop(sessionId: string, scrollTop: number): void {
    sliceOf(sessionId).scrollTop = Math.max(0, Math.round(scrollTop))
    persist(sessionId)
  }

  /* 删除会话对话 UI 状态 */
  function remove(sessionId: string): void {
    delete slices.value[sessionId]
    storage.remove(sessionId)
  }

  /* 清理已失效会话的持久化键 */
  function cleanup(validSessionIds: string[]): void {
    const valid = new Set(validSessionIds)
    for (const sessionId of Object.keys(slices.value)) {
      if (!valid.has(sessionId)) {
        remove(sessionId)
      }
    }
    storage.cleanup(validSessionIds)
  }

  return { ensure, sliceOf, setDraft, setAttachments, setScrollTop, remove, cleanup }
})
