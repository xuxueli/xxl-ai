/*
 * 项目服务：项目 1:1 强绑定本地磁盘目录，会话归属项目之下。
 *   - 目录选择对话框与跨域级联由 IPC 层编排，本服务只做项目持久化。
 */

import { basename, join, resolve } from 'path'
import { eq } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { getProjectsDir } from '@modules/common/main/config/paths'
import { t } from '@modules/common/main/i18n'
import { projectTable } from '@modules/plugin/project/main/schema'
import type { ProjectCreateInput, ProjectDTO } from '@modules/plugin/project/shared'

type ProjectRow = typeof projectTable.$inferSelect

/* 默认项目空间目录 */
function defaultProjectPath(): string {
  return join(getProjectsDir(), 'default')
}

/* 路径归一：Linux 大小写敏感，其它平台按不敏感比较 */
function normalizePath(value: string): string {
  const normalized = resolve(value)
  return process.platform === 'linux' ? normalized : normalized.toLowerCase()
}

/* 行记录 → DTO；默认项目按目录识别，用户重命名不影响 */
function toDTO(row: ProjectRow): ProjectDTO {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    defaultWorkspace: normalizePath(row.path) === normalizePath(defaultProjectPath()),
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 项目列表（最近更新优先） */
export function listProjects(): ProjectDTO[] {
  const rows = getDb().select().from(projectTable).all()
  return rows.map(toDTO).sort((a, b) => b.updateTime.localeCompare(a.updateTime))
}

/* 按主键读取项目 */
export function getProject(id: number): ProjectDTO | null {
  if (!id) {
    return null
  }
  const row = getDb().select().from(projectTable).where(eq(projectTable.id, id)).get()
  return row ? toDTO(row) : null
}

/* 创建项目：绑定一个本地目录，名称缺省取目录名 */
export function createProject(input: ProjectCreateInput): ProjectDTO {
  const path = (input.path ?? '').trim()
  if (!path) {
    throw new Error(t('runtime.error.projectFolderRequired'))
  }
  /* 1:1 强绑定：同一目录不允许重复建项目 */
  const duplicated = getDb().select().from(projectTable).where(eq(projectTable.path, path)).get()
  if (duplicated) {
    throw new Error(t('runtime.error.projectDuplicate'))
  }
  const now = new Date().toISOString()
  const record = {
    name: (input.name ?? '').trim() || basename(path) || path,
    path,
    addTime: now,
    updateTime: now
  }
  const inserted = getDb()
    .insert(projectTable)
    .values(record)
    .returning({ id: projectTable.id })
    .get()
  return toDTO({ id: inserted.id, ...record })
}

/* 重命名项目（仅改名称，目录绑定不变） */
export function renameProject(id: number, name: string): ProjectDTO {
  const db = getDb()
  const existing = id ? db.select().from(projectTable).where(eq(projectTable.id, id)).get() : undefined
  if (!existing) {
    throw new Error(t('runtime.error.projectMissing'))
  }
  const value = name.trim()
  if (!value) {
    throw new Error(t('runtime.error.projectNameRequired'))
  }
  const record = { ...existing, name: value, updateTime: new Date().toISOString() }
  db.update(projectTable).set(record).where(eq(projectTable.id, existing.id)).run()
  return toDTO(record)
}

/* 删除项目：会话 / 消息 / 终端 / 长期记忆由项目 IPC 编排各域 service 清理 */
export function deleteProject(id: number): void {
  if (!id) {
    return
  }
  getDb().delete(projectTable).where(eq(projectTable.id, id)).run()
}
