/*
 * 长期记忆域跨进程契约：独立记忆表，按项目沉淀。
 * @author xuxueli 2026-12-05
 */

/* 记忆固定长度上限（字符） */
export const MEMORY_MAX_CHARS = 2000

/* 记忆保鲜间隔：距上次生成超过该时长且有新消息时重新生成 */
export const MEMORY_REFRESH_MS = 5 * 60 * 1000

/* 长期记忆：仅存在记忆记录时才会出现在列表中 */
export interface MemoryDTO {
  /* 项目主键（记忆唯一键） */
  projectId: number
  /* 项目名（来自项目域实时查询） */
  projectName: string
  /* 记忆正文（Markdown） */
  content: string
  /* 记忆更新时间（ISO，生成或手动编辑） */
  updateTime: string
}

/* 保存记忆入参（手动编辑） */
export interface MemorySaveInput {
  /* 项目主键 */
  projectId: number
  /* 记忆正文 */
  content: string
}

/* 长期记忆内部状态：正文与生成游标（主进程与 Harness 数据端口共用） */
export interface MemoryState {
  /* 记忆正文 */
  content: string
  /* 上次生成纳入的最后一条消息时间（项目级游标，ISO） */
  lastMessageTime: string
  /* 记忆更新时间（ISO，生成或手动编辑） */
  updateTime: string
}
