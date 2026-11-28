/*
 * 上下文 token 估算：系统提示词与工具定义按字符估算，剩余归入对话消息。
 *   - CJK 约 1 token/字，其余约 4 字符/token；
 *   - 分项为估算值，仅用于顶栏展示与会话压缩判定。
 *
 * @author xuxueli 2026-11-29
 */

import type { Agent } from '@earendil-works/pi-agent-core'
import type { ContextBreakdown } from '@modules/common/shared/model'

/* 中英文混合估算 token */
export function estimateTokens(text: string): number {
  const cjkCount = text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0
  return Math.ceil(cjkCount + (text.length - cjkCount) / 4)
}

/* 上下文分项估算：系统提示词与工具定义按字符估算，剩余归入对话消息 */
export function contextBreakdownOf(agent: Agent, used: number): ContextBreakdown {
  const systemTokens = estimateTokens(agent.state.systemPrompt ?? '')
  const toolTokens = estimateTokens(JSON.stringify(agent.state.tools ?? []))
  return {
    systemTokens,
    toolTokens,
    messageTokens: Math.max(0, used - systemTokens - toolTokens)
  }
}
