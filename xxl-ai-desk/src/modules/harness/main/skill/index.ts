/*
 * SKILL 运行时装配：只保留当前 Agent 选中的技能，正文由 read_skill 按需读取。
 *
 * @author xuxueli 2026-11-29
 */

import type { SkillRuntimeConfig } from '@modules/plugin/skill/shared'

/* 按 Agent 选中 ID 过滤技能清单（保持数据源顺序） */
export function resolveSkills(
  skills: SkillRuntimeConfig[],
  skillIds: string[]
): SkillRuntimeConfig[] {
  if (skillIds.length === 0) {
    return []
  }
  return skills.filter((item) => skillIds.includes(item.id))
}
