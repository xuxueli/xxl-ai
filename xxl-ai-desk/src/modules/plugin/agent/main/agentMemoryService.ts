/*
 * Agent 长期记忆存储：随项目行保存记忆，提供列表、读取与手动保存。
 *   - 自动生成与触发已收拢到 Harness（memory/trigger），本文件只做数据支撑；
 *   - 存储经 project 域公共入口，worker 不访问数据库。
 *
 * @author xuxueli 2026-11-29
 */

import { t } from '@modules/common/main/i18n'
import { AGENT_MEMORY_MAX_CHARS } from '@modules/plugin/agent/shared'
import type { AgentMemoryDTO, AgentMemorySaveInput } from '@modules/plugin/agent/shared'
import { getProject, getProjectMemory, listProjectMemories, saveProjectMemory } from '@modules/settings/project/main'

/* 项目长期记忆列表：项目与记忆同表，一次查询后按生成时间倒序 */
export function listAgentMemories(): AgentMemoryDTO[] {
  return listProjectMemories().sort((a, b) => (b.updateTime || '').localeCompare(a.updateTime || ''))
}

/* 读取单个项目的记忆正文（未生成返回空串） */
export function getAgentMemory(projectId: number): string {
  return projectId ? getProjectMemory(projectId).content : ''
}

/* 手动保存记忆（内容截断到固定上限，游标保持不变） */
export function saveAgentMemory(input: AgentMemorySaveInput): AgentMemoryDTO {
  const project = getProject(input.projectId)
  if (!project) {
    throw new Error(t('runtime.error.projectMissing'))
  }
  const existing = getProjectMemory(project.id)
  const content = (input.content ?? '').slice(0, AGENT_MEMORY_MAX_CHARS)
  const saved = saveProjectMemory(project.id, content, existing.lastMessageTime)
  return { projectId: project.id, projectName: project.name, ...saved }
}
