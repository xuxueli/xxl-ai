/**
 * @fileoverview Schedule API（管理端 / 用户端公开接口）
 * @author xxl-ai 2026-01-01
 */
import { request } from '@/utils/request'
import type { PageModel, Response } from '@/types'
import type {
  ScheduleLog,
  ScheduleLogQuery,
  ScheduledTask,
  ScheduledTaskForm,
  ScheduledTaskQuery
} from '../types'

/** 管理端定时任务 API */
export const scheduleApi = {
  pageList(query: ScheduledTaskQuery): Promise<Response<PageModel<ScheduledTask>>> {
    const { pageNum, pageSize, ...search } = query
    return request({
      url: '/schedule/pageList',
      method: 'get',
      params: { offset: (pageNum - 1) * pageSize, pagesize: pageSize, ...search }
    })
  },
  load(id: number): Promise<Response<ScheduledTask>> {
    return request({ url: '/schedule/load', method: 'get', params: { id } })
  },
  insert(data: ScheduledTaskForm): Promise<Response<string>> {
    return request({ url: '/schedule/insert', method: 'post', data })
  },
  update(data: ScheduledTaskForm): Promise<Response<string>> {
    return request({ url: '/schedule/update', method: 'post', data })
  },
  delete(ids: number | number[]): Promise<Response<string>> {
    return request({
      url: '/schedule/delete',
      method: 'post',
      data: Array.isArray(ids) ? ids : [ids]
    })
  },
  setEnabled(id: number, enabled: boolean): Promise<Response<string>> {
    return request({ url: '/schedule/setEnabled', method: 'post', data: { id, enabled } })
  },
  runNow(id: number): Promise<Response<number>> {
    return request({ url: '/schedule/runNow', method: 'post', data: { id } })
  },
  logPageList(query: ScheduleLogQuery): Promise<Response<PageModel<ScheduleLog>>> {
    const { pageNum, pageSize, ...search } = query
    return request({
      url: '/schedule/log/pageList',
      method: 'get',
      params: { offset: (pageNum - 1) * pageSize, pagesize: pageSize, ...search }
    })
  },
  clearLogs(data: { taskId?: number; startTime?: string; endTime?: string }): Promise<Response<number>> {
    return request({ url: '/schedule/log/clear', method: 'post', data })
  }
}

/** 用户端定时任务 API（公开，uuid + visitorId 隔离） */
export const publicScheduleApi = {
  pageList(query: ScheduledTaskQuery & { uuid: string; visitorId: string }): Promise<Response<PageModel<ScheduledTask>>> {
    const { pageNum, pageSize, uuid, visitorId, ...search } = query
    return request({
      url: '/chat/schedule/pageList',
      method: 'get',
      params: { uuid, visitorId, offset: (pageNum - 1) * pageSize, pagesize: pageSize, ...search }
    })
  },
  load(uuid: string, visitorId: string, id: number): Promise<Response<ScheduledTask>> {
    return request({ url: '/chat/schedule/load', method: 'get', params: { uuid, visitorId, id } })
  },
  insert(data: Record<string, unknown>): Promise<Response<string>> {
    return request({ url: '/chat/schedule/insert', method: 'post', data })
  },
  update(data: Record<string, unknown>): Promise<Response<string>> {
    return request({ url: '/chat/schedule/update', method: 'post', data })
  },
  delete(data: { uuid: string; visitorId: string; ids: number[] }): Promise<Response<string>> {
    return request({ url: '/chat/schedule/delete', method: 'post', data })
  },
  setEnabled(uuid: string, visitorId: string, id: number, enabled: boolean): Promise<Response<string>> {
    return request({ url: '/chat/schedule/setEnabled', method: 'post', data: { uuid, visitorId, id, enabled } })
  },
  runNow(uuid: string, visitorId: string, id: number): Promise<Response<number>> {
    return request({ url: '/chat/schedule/runNow', method: 'post', data: { uuid, visitorId, id } })
  },
  logPageList(query: Omit<ScheduleLogQuery, 'agentId'> & { uuid: string; visitorId: string }): Promise<Response<PageModel<ScheduleLog>>> {
    const { pageNum, pageSize, uuid, visitorId, ...search } = query
    return request({
      url: '/chat/schedule/log/pageList',
      method: 'get',
      params: { uuid, visitorId, offset: (pageNum - 1) * pageSize, pagesize: pageSize, ...search }
    })
  },
  clearLogs(data: { uuid: string; visitorId: string; taskId?: number; startTime?: string; endTime?: string }): Promise<Response<number>> {
    return request({ url: '/chat/schedule/log/clear', method: 'post', data })
  }
}
