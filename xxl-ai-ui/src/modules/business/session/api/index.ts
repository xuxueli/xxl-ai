/**
 * @fileoverview Session API
 * @description 管理端会话查询接口，方法名与后端 SessionController 对齐；
 *     C 端公开对话接口见 chat 模块
 * @author xuxueli 2026-11-22
 */
import { request } from '@/utils/request'
import type { SessionDTO, SessionEvent, SessionMessage, SessionMessageQuery, SessionQuery } from '../types'
import type { PageModel, Response } from '@/types'

/** 会话管理 API，调用方式：sessionApi.pageList(...) */
export const sessionApi = {
  /**
   * 分页查询空间内会话列表
   *
   * @param query 页面查询条件
   * @returns 会话分页结果
   */
  pageList(query: SessionQuery): Promise<Response<PageModel<SessionDTO>>> {
    const { pageNum, pageSize, ...search } = query
    return request({
      url: '/session/pageList',
      method: 'get',
      params: {
        offset: (pageNum - 1) * pageSize,
        pagesize: pageSize,
        ...search
      }
    })
  },

  /**
   * 加载会话详情（按空间校验归属）
   *
   * @param id 会话主键
   * @returns 会话详情
   */
  load(id: number): Promise<Response<SessionDTO>> {
    return request({
      url: '/session/load',
      method: 'get',
      params: { id }
    })
  },

  /**
   * 分页查询会话消息明细（只返回消息正文，执行事件展开时按需加载；页面内按时间正序）
   *
   * @param query 消息查询条件
   * @returns 消息分页结果
   */
  msgList(query: SessionMessageQuery): Promise<Response<PageModel<SessionMessage>>> {
    const { pageNum, pageSize, ...search } = query
    return request({
      url: '/session/msgList',
      method: 'get',
      params: {
        offset: (pageNum - 1) * pageSize,
        pagesize: pageSize,
        ...search
      }
    })
  },

  /**
   * 查询单条消息的执行事件（展开会话过程时按需加载）
   *
   * @param sessionId 会话主键
   * @param messageId 消息主键
   * @param agentId Agent 主键（可按 Agent 过滤）
   * @returns 执行事件列表
   */
  msgEvents(sessionId: number, messageId: number, agentId?: number): Promise<Response<SessionEvent[]>> {
    return request({
      url: '/session/msgEvents',
      method: 'get',
      params: { sessionId, messageId, agentId }
    })
  },

  /**
   * 删除会话：单条或批量，连带删除消息与执行事件
   *
   * @param ids 会话主键或主键集合
   * @returns 删除结果
   */
  delete(ids: number | number[]): Promise<Response<string>> {
    return request({
      url: '/session/delete',
      method: 'post',
      data: Array.isArray(ids) ? ids : [ids]
    })
  }
}
