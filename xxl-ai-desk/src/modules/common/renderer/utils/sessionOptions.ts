/*
 * 会话属性选项：推理等级与资源权限的文案键及下拉选项。
 *   - 输入框与定时任务编辑共用，避免两处各写一份映射；
 *   - 文案统一取 chat.* 词条，保证同一概念在不同入口说法一致。
 * @author xuxueli 2026-11-15
 */

import { t } from '@modules/common/renderer/i18n'
import { REASONING_LEVELS, type ReasoningLevel } from '@modules/common/shared/model'
import { RESOURCE_PERMISSIONS, type ResourcePermission } from '@modules/common/shared/resourcePermission'

/* 推理等级文案键：中英文均展示 Default / Low / High / Max 的本地化文案 */
export const REASONING_LABEL_KEYS: Record<ReasoningLevel, string> = {
  default: 'chat.reasoningDefault',
  low: 'chat.reasoningLow',
  high: 'chat.reasoningHigh',
  max: 'chat.reasoningMax'
}

/* 资源权限文案键 */
export const RESOURCE_PERMISSION_LABEL_KEYS: Record<ResourcePermission, string> = {
  'read-only': 'chat.resourcePermissionReadOnly',
  'workspace-write': 'chat.resourcePermissionWorkspaceWrite',
  'full-access': 'chat.resourcePermissionFullAccess'
}

/* 推理等级下拉选项 */
export function reasoningLevelOptions(): Array<{ value: ReasoningLevel; label: string }> {
  return REASONING_LEVELS.map((level) => ({
    value: level,
    label: t(REASONING_LABEL_KEYS[level])
  }))
}

/* 资源权限下拉选项 */
export function resourcePermissionOptions(): Array<{ value: ResourcePermission; label: string }> {
  return RESOURCE_PERMISSIONS.map((value) => ({
    value,
    label: t(RESOURCE_PERMISSION_LABEL_KEYS[value])
  }))
}
