/*
 * 浏览器工具结果格式化：页面标题 / 地址、语义快照与内联变化摘要。
 * 仅负责把结构化结果转成模型可读文本，不参与页面动作。
 *
 * @author xuxueli 2026-10-31
 */

import type { BrowserActionResult, BrowserSnapshotNode } from '@modules/toolPanel/browser/shared'
import { tr, type ToolContext } from '../toolkit'

/* 页面标题 / 地址摘要 */
export function pageHeader(result: BrowserActionResult, context: ToolContext): string {
  return [
    tr(context, 'runtime.tool.titleLabel', [result.title || '-']),
    tr(context, 'runtime.tool.urlLabel', [result.url || ''])
  ].join('\n')
}

/* 快照节点 → 紧凑缩进语义树（上下文行无 ref，节点状态与可见性标记随行展示） */
function formatNodes(nodes: BrowserSnapshotNode[], context: ToolContext): string {
  if (nodes.length === 0) {
    return tr(context, 'runtime.tool.snapshotEmpty')
  }
  const depths = nodes.map((node) => node.depth ?? 0)
  const baseDepth = Math.min(...depths)
  const lines = nodes.map((node) => {
    const indent = '  '.repeat(Math.min(Math.max((node.depth ?? 0) - baseDepth, 0), 8))
    const name = node.name ? ` "${node.name}"` : ''
    if (!node.ref) {
      return `${indent}- ${node.role}${name}`
    }
    const flags = [
      ...(node.states ?? []),
      node.disabled ? 'disabled' : '',
      node.checked ? 'checked' : '',
      node.value ? `value="${node.value.slice(0, 80)}"` : '',
      node.href ? node.href : '',
      node.covered ? tr(context, 'runtime.tool.snapshotCovered') : '',
      node.offscreen ? tr(context, 'runtime.tool.snapshotOffscreen') : ''
    ]
      .filter(Boolean)
      .join(' ')
    return `${indent}- [${node.ref}] ${node.role}${name}${flags ? ` ${flags}` : ''}`
  })
  return lines.join('\n')
}

/* 快照文本：标题 / 地址 + 语义树 + 截断提示 */
export function snapshotText(result: BrowserActionResult, context: ToolContext): string {
  const nodes = result.nodes ?? []
  const body = formatNodes(nodes, context)
  const truncatedTip =
    (result.totalNodes ?? 0) > nodes.filter((node) => Boolean(node.ref)).length
      ? `\n${tr(context, 'runtime.tool.snapshotTruncated', [
          result.totalNodes ?? 0,
          nodes.filter((node) => Boolean(node.ref)).length
        ])}`
      : ''
  const header = tr(context, 'runtime.tool.interactiveElements')
  return `${pageHeader(result, context)}\n\n${header}\n${body}${truncatedTip}`
}

/* 变化摘要：新增 / 变化 / 消失 ref 列表（无变化返回空串） */
function diffLine(result: BrowserActionResult, context: ToolContext): string {
  const state = result.pageState
  if (!state) {
    return ''
  }
  const added = state.addedRefs
  const changed = state.changedRefs
  const removed = state.removedRefs
  if (added.length === 0 && changed.length === 0 && removed.length === 0) {
    return ''
  }
  return tr(context, 'runtime.tool.observeDiff', [
    added.slice(0, 20).join(',') || '-',
    changed.slice(0, 20).join(',') || '-',
    removed.slice(0, 20).join(',') || '-'
  ])
}

/*
 * 写动作内联的页面状态：
 *   - 小页面（节点数未超阈值）直接附完整语义快照 + 变化摘要；
 *   - 大页面只列变化元素与提示，避免单次工具结果膨胀。
 */
export function pageStateText(result: BrowserActionResult, context: ToolContext): string {
  const state = result.pageState
  if (!state) {
    return ''
  }
  const nodes = state.nodes ?? []
  const refNodes = nodes.filter((node) => Boolean(node.ref))
  const diff = diffLine(result, context)
  if (state.totalNodes <= 80 && nodes.length <= 100) {
    const body = formatNodes(nodes, context)
    const truncatedTip =
      state.totalNodes > refNodes.length
        ? `\n${tr(context, 'runtime.tool.snapshotTruncated', [
            state.totalNodes,
            refNodes.length
          ])}`
        : ''
    return [
      '---',
      tr(context, 'runtime.tool.pageStateTitle', [state.snapshotId || '-']),
      diff,
      body + truncatedTip
    ]
      .filter(Boolean)
      .join('\n')
  }
  const changedRefs = new Set([...state.addedRefs, ...state.changedRefs])
  const shown = refNodes.filter((node) => changedRefs.has(node.ref))
  const lines = [
    '---',
    tr(context, 'runtime.tool.pageStateTitle', [state.snapshotId || '-']),
    diff,
    shown.length > 0 ? formatNodes(shown, context) : '',
    tr(context, 'runtime.tool.observeHint')
  ].filter(Boolean)
  return lines.join('\n')
}

/* 动作结果文本：摘要 + 页面头 + 内联页面状态 */
export function actionResultText(
  result: BrowserActionResult,
  context: ToolContext,
  summary: string
): string {
  const state = pageStateText(result, context)
  return [`${summary}\n${pageHeader(result, context)}`, state].filter(Boolean).join('\n')
}
