/*
 * 浏览器元素 ref 元数据缓存（渲染层）：记住最近快照里 ref 对应的角色 / 名称。
 *   - 页面刷新或导航后页面内 ref 表会清空，渲染层据此把描述下发回页面做唯一重定位；
 *   - 仅展示与定位辅助数据，不参与动作结果判定；按标签页维护并限制条目数。
 * @author xuxueli 2026-12-31
 */

import type { BrowserSnapshotNode } from '@modules/toolPanel/browser/shared'

/* ref 对应的元素描述（用于失效后按语义唯一重定位） */
export interface BrowserRefMeta {
  role: string
  name: string
  tag?: string
}

/* 单标签页缓存上限：只保留最近快照出现过的元素描述 */
const MAX_REFS_PER_TAB = 400

/* 标签页 ID → ref 描述表（按插入顺序，超限从最旧条目淘汰） */
const refsByTab = new Map<string, Map<string, BrowserRefMeta>>()

/* 记录一次快照节点的 ref 描述 */
export function rememberSnapshotRefs(tabId: string, nodes: BrowserSnapshotNode[]): void {
  if (!tabId || nodes.length === 0) {
    return
  }
  let entries = refsByTab.get(tabId)
  if (!entries) {
    entries = new Map()
    refsByTab.set(tabId, entries)
  }
  for (const node of nodes) {
    if (!node.ref || !node.role) {
      continue
    }
    /* 重新插入保持「最近使用在末尾」的顺序 */
    entries.delete(node.ref)
    entries.set(node.ref, { role: node.role, name: node.name ?? '', tag: node.tag })
  }
  while (entries.size > MAX_REFS_PER_TAB) {
    const oldest = entries.keys().next().value
    if (oldest === undefined) {
      break
    }
    entries.delete(oldest)
  }
}

/* 为一次动作收集 ref 线索（仅包含已知描述） */
export function refHintsFor(
  tabId: string,
  refs: Array<string | undefined>
): Record<string, BrowserRefMeta> {
  const entries = refsByTab.get(tabId)
  const hints: Record<string, BrowserRefMeta> = {}
  if (!entries) {
    return hints
  }
  for (const ref of refs) {
    if (!ref) {
      continue
    }
    const meta = entries.get(ref)
    if (meta) {
      hints[ref] = meta
    }
  }
  return hints
}

/* 清理标签页 ref 缓存（关闭标签 / 宿主销毁） */
export function clearTabRefs(tabId: string): void {
  refsByTab.delete(tabId)
}
