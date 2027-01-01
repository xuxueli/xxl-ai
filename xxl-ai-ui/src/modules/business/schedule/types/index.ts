/**
 * @fileoverview Schedule 类型定义
 * @author xxl-ai 2026-01-01
 */

/** 会话设置方式：new-每次新建、reuse-复用上次会话 */
export type ScheduleSessionMode = 'new' | 'reuse'
/** 会话阻塞策略：skip-本次忽略、force-强制执行 */
export type ScheduleSessionBlockPolicy = 'skip' | 'force'
/** 调度过期策略：ignore-忽略、runOnce-立即补跑一次 */
export type ScheduleExpiredPolicy = 'ignore' | 'runOnce'
/** 日志运行状态：running/success/skipped/failed */
export type ScheduleLogStatus = 'running' | 'success' | 'skipped' | 'failed'
/** 日志触发方式：schedule-定时、manual-立即运行、expired-过期补偿 */
export type ScheduleLogTrigger = 'schedule' | 'manual' | 'expired'

/** 定时任务展示实体 */
export interface ScheduledTask {
  id: number
  visitorId: string
  name: string
  handlePrompt: string
  agentId: number
  agentName?: string
  triggerExpression: string
  handleSessionMode: ScheduleSessionMode
  handleSessionBlockPolicy: ScheduleSessionBlockPolicy
  triggerExpiredPolicy: ScheduleExpiredPolicy
  handleTimeoutMinutes: number
  triggerEnabled: number
  triggerLastAt?: string
  addTime?: string
  updateTime?: string
  nextRunAt?: string | null
  [key: string]: unknown
}

/** 定时任务新增/修改入参 */
export interface ScheduledTaskForm {
  uuid?: string
  id?: number
  visitorId?: string
  name: string
  handlePrompt: string
  agentId?: number
  triggerExpression: string
  handleSessionMode: ScheduleSessionMode
  handleSessionBlockPolicy: ScheduleSessionBlockPolicy
  triggerExpiredPolicy: ScheduleExpiredPolicy
  handleTimeoutMinutes: number
  triggerEnabled: boolean
}

/** 定时任务列表查询参数 */
export interface ScheduledTaskQuery {
  pageNum: number
  pageSize: number
  name?: string
  agentId?: number
  visitorId?: string
}

/** 定时任务运行日志实体 */
export interface ScheduleLog {
  id: number
  taskId: number
  taskName?: string
  visitorId: string
  agentId: number
  agentName?: string
  triggerType: ScheduleLogTrigger
  triggerSlotAt?: string
  handleStatus: ScheduleLogStatus
  handleSessionId: number
  sessionTitle?: string
  handleError?: string
  addTime?: string
  updateTime?: string
}

/** 定时任务日志查询参数 */
export interface ScheduleLogQuery {
  pageNum: number
  pageSize: number
  taskId?: number
  agentId?: number
  visitorId?: string
  startTime?: string
  endTime?: string
}
