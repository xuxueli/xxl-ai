/**
 * 会话状态刷新：后台会话（前台流已断开）结束后定时回读列表，同步左侧运行状态点。
 */
import { ref } from 'vue'
import type { Ref } from 'vue'
import type { Session } from '@/modules/business/session/types'
import type { SessionStatusPayload } from './useChatStream'

export function useSessionStatusRefresh(options: {
  /* 左侧会话列表（唯一状态数据源） */
  sessionList: Ref<Session[]>
  /* 该会话是否已被前台流兜底对账跟踪（跟踪中的会话由 SSE / 对账维护，不再轮询覆盖） */
  isReconciling: (sessionId: number) => boolean
  /* 回读会话列表；无访客标识时返回 null */
  fetchSessions: () => Promise<Session[] | null>
}) {
  /** 会话状态刷新间隔（毫秒）：后台会话（前台流已断开）结束后同步左侧状态点 */
  const STATUS_REFRESH_INTERVAL_MILLIS = 5000
  /** 会话状态刷新定时器：仅在存在未被前台流跟踪的运行中会话时启用 */
  const statusTimer = ref<number | undefined>(undefined)
  /** 页面是否已卸载：卸载后不再重建状态刷新定时器，避免后台请求残留 */
  const statusRefreshDisposed = ref(false)

  /** 会话是否运行中：只读服务端下发的会话状态（SSE session 事件实时同步） */
  function isSessionRunning(session: Session) {
    return session.status === 'running'
  }

  /** 应用服务端会话状态快照：列表与当前会话共用同一数据源 */
  function applySessionStatus(payload: SessionStatusPayload) {
    const session = options.sessionList.value.find((item) => item.id === payload.sessionId)
    if (session) session.status = payload.status
    syncStatusRefresh()
  }

  /** 同步会话状态刷新：仅当存在未被前台流跟踪的运行中会话时轮询 */
  function syncStatusRefresh() {
    if (statusRefreshDisposed.value) return
    const pending = options.sessionList.value.some((item) => item.status === 'running' && !options.isReconciling(item.id))
    if (pending && statusTimer.value === undefined) {
      statusTimer.value = window.setInterval(() => void refreshSessionStatuses(), STATUS_REFRESH_INTERVAL_MILLIS)
    } else if (!pending) {
      stopStatusRefresh()
    }
  }

  /** 停止会话状态刷新 */
  function stopStatusRefresh() {
    if (statusTimer.value === undefined) return
    window.clearInterval(statusTimer.value)
    statusTimer.value = undefined
  }

  /**
   * 按服务端会话状态刷新左侧状态点
   *   - 后台会话（切换 / 新建对话后前台流已断开）结束不会再有 SSE 终态，需定时回读；
   *   - 只合并 status，保留本地标题等字段；前台流跟踪中的会话由 SSE / 对账维护，避免旧快照覆盖终态。
   */
  async function refreshSessionStatuses() {
    try {
      const list = await options.fetchSessions()
      // 无访客标识 / 回读失败时不合并，保留本地状态
      if (list) {
        for (const item of list) {
          if (options.isReconciling(item.id)) continue
          const session = options.sessionList.value.find((current) => current.id === item.id)
          if (session && item.status && session.status !== item.status) session.status = item.status
        }
      }
    } catch {
      // 刷新失败保留定时器，下一轮重试
    }
    syncStatusRefresh()
  }

  return {
    statusRefreshDisposed,
    isSessionRunning,
    applySessionStatus,
    syncStatusRefresh,
    stopStatusRefresh
  }
}
