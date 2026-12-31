/*
 * 会话运行时缓存：按会话复用 Agent；配置指纹变化时重建。
 *   - activeAgents 与缓存解耦：缓存清理后终止请求仍能命中当前运行；
 *   - abortedSessions 覆盖「Agent 尚未创建完成就点击终止」的场景。
 *
 * @author xuxueli 2026-11-29
 */

import type { Agent } from '@earendil-works/pi-agent-core'

/* 会话级 Agent 运行时缓存：同一会话复用上下文；指纹变化时重建 */
interface CachedRuntime {
  fingerprint: string
  runtime: Promise<Agent>
}
const runtimes = new Map<number, CachedRuntime>()

/* 正在执行一轮的 Agent：与运行时缓存解耦，终止请求始终命中当前运行 */
const activeAgents = new Map<number, Agent>()

/* 已请求终止的会话 */
const abortedSessions = new Set<number>()

/* 获取（或创建）会话 Agent：指纹一致时复用，否则重建 */
export function acquireAgent(
  sessionId: number,
  fingerprint: string,
  create: () => Promise<Agent>
): Promise<Agent> {
  const cached = runtimes.get(sessionId)
  if (cached && cached.fingerprint === fingerprint) {
    return cached.runtime
  }
  const runtime = create()
  runtimes.set(sessionId, { fingerprint, runtime })
  /* 创建失败自动驱逐：避免同指纹后续调用永久命中已失败 Promise；仅清理自身写入的缓存 */
  void runtime.catch(() => {
    if (runtimes.get(sessionId)?.runtime === runtime) {
      runtimes.delete(sessionId)
    }
  })
  return runtime
}

/* 释放会话 Agent（删除会话 / 清理运行时） */
export function evictAgent(sessionId: number): void {
  runtimes.delete(sessionId)
}

/* 标记会话开始新一轮（清除上一次终止标记） */
export function clearSessionAbort(sessionId: number): void {
  abortedSessions.delete(sessionId)
}

/* 会话是否已被请求终止 */
export function isSessionAborted(sessionId: number): boolean {
  return abortedSessions.has(sessionId)
}

/* 登记当前正在执行的一轮 */
export function markActiveAgent(sessionId: number, agent: Agent): void {
  if (sessionId) {
    activeAgents.set(sessionId, agent)
  }
}

/* 当前一轮结束 */
export function unmarkActiveAgent(sessionId: number): void {
  if (sessionId) {
    activeAgents.delete(sessionId)
  }
}

/* 中断会话当前生成：先登记终止标记（Agent 未就绪也不会丢），再中止运行中的 Agent */
export async function abortAgent(sessionId: number): Promise<void> {
  abortedSessions.add(sessionId)
  /* 优先命中正在执行的一轮：即使运行时缓存已被重置清理，终止也能立即生效 */
  const active = activeAgents.get(sessionId)
  if (active) {
    active.abort()
    return
  }
  const cached = runtimes.get(sessionId)
  if (cached) {
    try {
      const agent = await cached.runtime
      agent.abort()
    } catch {
      /* Agent 创建失败无需中止 */
    }
  }
}
