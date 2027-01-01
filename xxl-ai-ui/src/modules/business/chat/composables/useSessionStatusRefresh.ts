/**
 * 会话列表刷新：定时回读会话列表，同步左侧状态点并发现定时任务等后台产生的会话与消息。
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
  /* 服务端会话产生新活动（定时任务触发 / 完成）时通知，由页面决定是否刷新当前会话 */
  onSessionActivity?: (sessionId: number) => void
}) {
  /** 会话列表刷新间隔（毫秒）：同步左侧状态点并发现后台会话变化 */
  const STATUS_REFRESH_INTERVAL_MILLIS = 5000
  /** 会话列表刷新定时器：页面存活期间持续轮询（定时任务触发不会主动推送） */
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

  /** 同步会话状态刷新：页面存活期间持续轮询，及时同步后台会话状态与新增会话 */
  function syncStatusRefresh() {
    if (statusRefreshDisposed.value) return
    if (statusTimer.value === undefined) {
      statusTimer.value = window.setInterval(() => void refreshSessionStatuses(), STATUS_REFRESH_INTERVAL_MILLIS)
    }
  }

  /** 停止会话状态刷新 */
  function stopStatusRefresh() {
    if (statusTimer.value === undefined) return
    window.clearInterval(statusTimer.value)
    statusTimer.value = undefined
  }

  /**
   * 按服务端会话列表刷新
   *   - 后台会话（切换 / 新建对话后前台流已断开）结束不会再有 SSE 终态，需定时回读；
   *   - 定时任务触发会新建会话或复用会话，轮询发现后补齐列表并通知当前会话回读消息；
   *   - 已有会话只合并 status，保留本地标题等字段；前台流跟踪中的会话由 SSE / 对账维护，避免旧快照覆盖终态。
   */
  async function refreshSessionStatuses() {
    try {
      const list = await options.fetchSessions()
      // 无访客标识 / 回读失败时不合并，保留本地状态
      if (list) {
        const added: Session[] = []
        for (const item of list) {
          const session = options.sessionList.value.find((current) => current.id === item.id)
          if (!session) {
            added.push({ ...item })
            continue
          }
          const reconciling = options.isReconciling(item.id)
          const prevUpdateTime = session.updateTime ?? ''
          if (!reconciling && item.status && session.status !== item.status) {
            session.status = item.status
          }
          // 定时任务会话更新时间变化代表服务端产生了新活动（触发 / 完成），本地手动对话无需额外回读
          if (!reconciling && item.triggerType === 'schedule'
            && prevUpdateTime && item.updateTime && item.updateTime !== prevUpdateTime) {
            options.onSessionActivity?.(item.id)
          }
          if (item.updateTime) session.updateTime = item.updateTime
        }
        // 新会话置顶（列表按 id 倒序）
        if (added.length > 0) {
          options.sessionList.value.push(...added)
          options.sessionList.value.sort((a, b) => b.id - a.id)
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
