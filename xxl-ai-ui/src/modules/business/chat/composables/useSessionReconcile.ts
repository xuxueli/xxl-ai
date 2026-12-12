/**
 * 生成中兜底对账：按会话轮询消息，后端已无生成中消息时断开残留流并回读终态。
 */
import type { Ref } from 'vue'
import type { Session, SessionMessage } from '@/modules/business/session/types'

export function useSessionReconcile(options: {
  /* 读取当前前台流标识（token 变化代表视图已切换或流已失效） */
  currentToken: () => number
  /* 使当前前台流失效：token 自增并停止读流 */
  invalidateStream: () => void
  /* 回读会话消息（以数据库为准） */
  fetchMessages: (sessionId: number) => Promise<SessionMessage[]>
  /* 应用终态消息：仅在当前会话时由页面替换消息列表并吸底 */
  applyTerminalMessages: (sessionId: number, messages: SessionMessage[]) => Promise<void>
  /* 消息终态 → 会话状态 */
  resolveSessionStatus: (status?: SessionMessage['status']) => Session['status']
  /* 左侧会话列表（回写状态点） */
  sessionList: Ref<Session[]>
  /* 同步会话状态刷新定时器 */
  syncStatusRefresh: () => void
  /* 终态落库后继续消费该会话的发送队列 */
  onReconciled: (sessionId: number) => void
}) {
  /** 兜底对账定时器：sessionId → 定时器（防止 SSE 终态丢失导致一直等待） */
  const reconcileTimers = new Map<number, number>()
  /** 对账间隔（毫秒）：仅在会话存在生成中消息时轮询 */
  const RECONCILE_INTERVAL_MILLIS = 5000

  /** 停止兜底对账：不传会话时清空全部 */
  function stopReconcile(sessionId?: number) {
    if (sessionId == null) {
      for (const timer of reconcileTimers.values()) window.clearInterval(timer)
      reconcileTimers.clear()
      options.syncStatusRefresh()
      return
    }
    const timer = reconcileTimers.get(sessionId)
    if (timer) {
      window.clearInterval(timer)
      reconcileTimers.delete(sessionId)
    }
    // 对账停止后若会话仍在运行：交给状态定时回读收敛，避免状态点长期停在运行中
    options.syncStatusRefresh()
  }

  /** 启动兜底对账：SSE 终态丢失时以数据库为准收敛 */
  function startReconcile(sessionId: number, token: number) {
    stopReconcile(sessionId)
    const timer = window.setInterval(() => {
      void reconcileSession(sessionId, token)
    }, RECONCILE_INTERVAL_MILLIS)
    reconcileTimers.set(sessionId, timer)
    options.syncStatusRefresh()
  }

  /** 兜底对账：后端已无生成中消息时断开残留流并回读 */
  async function reconcileSession(sessionId: number, token: number) {
    // 视图已切换 / 流已失效：停止该会话对账
    if (options.currentToken() !== token) {
      stopReconcile(sessionId)
      return
    }
    try {
      const list = await options.fetchMessages(sessionId)
      if (options.currentToken() !== token) {
        stopReconcile(sessionId)
        return
      }
      const running = list.some((msg) => msg.role === 'assistant' && msg.status === 'running')
      // 仍有生成中消息：等待下一轮
      if (running) return
      stopReconcile(sessionId)
      // 终态已落库：使旧流回调失效，并断开前台读流
      options.invalidateStream()
      await options.applyTerminalMessages(sessionId, list)
      const lastAssistant = [...list].reverse().find((msg) => msg.role === 'assistant')
      const session = options.sessionList.value.find((item) => item.id === sessionId)
      const sessionStatus = options.resolveSessionStatus(lastAssistant?.status)
      if (session && sessionStatus) session.status = sessionStatus
      options.syncStatusRefresh()
      options.onReconciled(sessionId)
    } catch {
      // 对账失败保留定时器，下一轮重试
    }
  }

  return { reconcileTimers, startReconcile, stopReconcile }
}
