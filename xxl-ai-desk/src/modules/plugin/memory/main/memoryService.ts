/*
 * 长期记忆服务：独立记忆表的读写，按项目保存一条记录。
 *   - 自动生成由 Harness 触发，本服务只做数据支撑；
 *   - 项目名不落库，列表按 project_id 从项目域读取，避免冗余与改名不一致。
 *
 * @author xuxueli 2026-12-05
 */

import { eq } from 'drizzle-orm'
import log from 'electron-log/main'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import { getProject, listProjects } from '@modules/plugin/project/main'
import { clipMarkdown } from '@modules/common/shared'
import { MEMORY_MAX_CHARS } from '../shared'
import type { MemoryDTO, MemorySaveInput, MemoryState } from '../shared'
import { memoryTable } from './schema'

type MemoryRow = typeof memoryTable.$inferSelect

/* 行记录 + 项目名 → DTO */
function toDTO(row: MemoryRow, projectName: string): MemoryDTO {
  return {
    projectId: row.projectId,
    projectName,
    content: row.content,
    updateTime: row.updateTime
  }
}

/* 清理孤儿记忆：项目已不存在时直接删除，并记录日志 */
export function pruneOrphanMemories(): void {
  const projectIds = new Set(listProjects().map((project) => project.id))
  const db = getDb()
  const orphans = db
    .select()
    .from(memoryTable)
    .all()
    .filter((row) => !projectIds.has(row.projectId))
  for (const row of orphans) {
    db.delete(memoryTable).where(eq(memoryTable.projectId, row.projectId)).run()
    log.info(`[memory] 清理孤儿记忆 project=${row.projectId}`)
  }
}

/* 长期记忆列表：只查询存在的记忆记录，项目名实时取项目域，按更新时间倒序 */
export function listMemories(): MemoryDTO[] {
  pruneOrphanMemories()
  const projectNames = new Map(listProjects().map((project) => [project.id, project.name]))
  return getDb()
    .select()
    .from(memoryTable)
    .all()
    .filter((row) => row.content.trim())
    .map((row) => toDTO(row, projectNames.get(row.projectId) ?? ''))
    .sort((a, b) => b.updateTime.localeCompare(a.updateTime))
}

/* 读取指定项目的记忆状态（未生成返回空字段） */
export function getMemoryState(projectId: number): MemoryState {
  if (!projectId) {
    return { content: '', lastMessageTime: '', updateTime: '' }
  }
  const row = getDb().select().from(memoryTable).where(eq(memoryTable.projectId, projectId)).get()
  return {
    content: row?.content ?? '',
    lastMessageTime: row?.lastMessageTime ?? '',
    updateTime: row?.updateTime ?? ''
  }
}

/* 保存记忆：内容为空时删除记录；生成由调用方提供历史记忆与新内容 */
export function saveMemory(
  projectId: number,
  content: string,
  lastMessageTime: string
): MemoryDTO {
  if (!projectId) {
    throw new Error(t('runtime.error.projectMissing'))
  }
  const project = getProject(projectId)
  if (!project) {
    throw new Error(t('runtime.error.projectMissing'))
  }
  const db = getDb()
  const value = clipMarkdown(content ?? '', MEMORY_MAX_CHARS)
  if (!value.trim()) {
    db.delete(memoryTable).where(eq(memoryTable.projectId, projectId)).run()
    return { projectId, projectName: project.name, content: '', updateTime: '' }
  }
  const updateTime = new Date().toISOString()
  db.insert(memoryTable)
    .values({ projectId, content: value, lastMessageTime, updateTime })
    .onConflictDoUpdate({
      target: memoryTable.projectId,
      set: { content: value, lastMessageTime, updateTime }
    })
    .run()
  return { projectId, projectName: project.name, content: value, updateTime }
}

/* 手动编辑记忆：只允许修改已存在的记忆，游标沿用记录 */
export function updateMemoryContent(input: MemorySaveInput): MemoryDTO {
  const existing = getDb()
    .select()
    .from(memoryTable)
    .where(eq(memoryTable.projectId, input.projectId))
    .get()
  if (!existing) {
    throw new Error(t('runtime.error.memoryMissing'))
  }
  return saveMemory(existing.projectId, input.content ?? '', existing.lastMessageTime)
}
