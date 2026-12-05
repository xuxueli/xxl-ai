/**
 * @fileoverview Chat API
 * @description C 端公开对话接口（免登录，按发布 URL 直接访问），方法名与后端 ChatController 对齐；
 *     管理端对话查询见 session 模块接口
 * @author xuxueli 2026-11-22
 */
import { request } from '@/utils/request'
import type { Response } from '@/types'
import type { AgentChatInfo, WorkspaceFileContent, WorkspaceFileEntry } from '../types'
import type { Session, SessionAttachment, SessionMessage } from '@/modules/business/session/types'

const BASE = import.meta.env.VITE_APP_BASE_API ?? ''

/** 公开对话 API，调用方式：chatApi.sendStream(...) */
export const chatApi = {
  /**
   * 签发访客标识（服务端生成，前端获取后自行持久化）
   *
   * @returns 访客标识
   */
  createVisitor(): Promise<Response<string>> {
    return request({
      url: '/chat/visitor/create',
      method: 'get'
    })
  },

  /**
   * 创建对话
   *
   * @param uuid Agent 发布 UUID
   * @param visitorId 访客标识
   * @returns 对话信息
   */
  createSession(uuid: string, visitorId: string): Promise<Response<Session>> {
    return request({
      url: '/chat/session/create',
      method: 'get',
      params: { uuid, visitorId }
    })
  },

  /**
   * 查询对话列表（按访客隔离）
   *
   * @param uuid Agent 发布 UUID
   * @param visitorId 访客标识
   * @returns 对话列表
   */
  listSession(uuid: string, visitorId: string): Promise<Response<Session[]>> {
    return request({
      url: '/chat/session/list',
      method: 'get',
      params: { uuid, visitorId }
    })
  },

  /**
   * 查询会话详情（公开观测：指标与上下文快照）
   */
  loadSessionDetail(sessionId: number): Promise<Response<Session>> {
    return request({
      url: '/chat/session/detail',
      method: 'get',
      // 加时间戳避免浏览器 / 代理缓存轮询结果
      params: { sessionId, _t: Date.now() }
    })
  },

  /**
   * 修改对话标题
   *
   * @param sessionId 对话主键
   * @param title 新标题
   * @returns 保存结果
   */
  renameSession(sessionId: number, title: string): Promise<Response<string>> {
    return request({
      url: '/chat/session/rename',
      method: 'get',
      params: { sessionId, title }
    })
  },

  /**
   * 删除对话
   *
   * @param sessionId 对话主键
   * @returns 删除结果
   */
  deleteSession(sessionId: number): Promise<Response<string>> {
    return request({
      url: '/chat/session/delete',
      method: 'get',
      params: { sessionId }
    })
  },

  /**
   * 查询消息列表（公开访问，按对话 ID）
   *
   * @param sessionId 对话主键
   * @returns 消息列表
   */
  listMsg(sessionId: number): Promise<Response<SessionMessage[]>> {
    return request({
      url: '/chat/session/msgList',
      method: 'get',
      params: { sessionId }
    })
  },

  /**
   * 删除消息（公开访问）：删除用户提问时后端会连带删除其后的助手回复
   *
   * @param sessionId 对话主键
   * @param id 消息主键
   * @returns 删除结果
   */
  deleteMsg(sessionId: number, id: number): Promise<Response<string>> {
    return request({
      url: '/chat/session/msgDelete',
      method: 'post',
      params: { sessionId },
      data: [id]
    })
  },

  /**
   * 查询 Agent 基础信息
   *
   * @param uuid Agent 发布 UUID
   * @returns Agent 公开信息
   */
  loadAgentInfo(uuid: string): Promise<Response<AgentChatInfo>> {
    return request({
      url: '/chat/load',
      method: 'get',
      params: { uuid }
    })
  },

  /**
   * 上传会话文件：落到当前 Agent×访客工作区 tmp 目录
   */
  uploadFile(uuid: string, visitorId: string, file: File): Promise<Response<SessionAttachment>> {
    const formData = new FormData()
    formData.append('file', file)
    return request({
      url: '/chat/file/upload',
      method: 'post',
      params: { uuid, visitorId },
      data: formData,
      timeout: 60000,
      headers: { repeatSubmit: false }
    })
  },

  /**
   * 删除待发送附件：仅允许工作区 tmp 目录
   */
  deleteFile(uuid: string, visitorId: string, path: string): Promise<Response<string>> {
    return request({
      url: '/chat/file/delete',
      method: 'post',
      params: { uuid, visitorId, path }
    })
  },

  /**
   * 工作区文件树：列出目录直接子项
   */
  listWorkspaceFiles(uuid: string, visitorId: string, path = ''): Promise<Response<WorkspaceFileEntry[]>> {
    return request({
      url: '/chat/file/list',
      method: 'get',
      params: { uuid, visitorId, path }
    })
  },

  /**
   * 工作区文本文件内容（只读预览）
   */
  readWorkspaceFile(uuid: string, visitorId: string, path: string): Promise<Response<WorkspaceFileContent>> {
    return request({
      url: '/chat/file/content',
      method: 'get',
      params: { uuid, visitorId, path }
    })
  },

  /**
   * 图片内联预览地址
   */
  previewWorkspaceFileUrl(uuid: string, visitorId: string, path: string): string {
    return `${BASE}/chat/file/preview?${new URLSearchParams({ uuid, visitorId, path }).toString()}`
  },

  /**
   * 音频 / 视频流式播放地址（支持 Range）
   */
  mediaWorkspaceFileUrl(uuid: string, visitorId: string, path: string): string {
    return `${BASE}/chat/file/media?${new URLSearchParams({ uuid, visitorId, path }).toString()}`
  },

  /**
   * 浏览器新页面打开地址
   */
  viewWorkspaceFileUrl(uuid: string, visitorId: string, path: string): string {
    return `${BASE}/chat/file/view?${new URLSearchParams({ uuid, visitorId, path }).toString()}`
  },

  /**
   * 文件下载地址
   */
  downloadWorkspaceFileUrl(uuid: string, visitorId: string, path: string): string {
    return `${BASE}/chat/file/download?${new URLSearchParams({ uuid, visitorId, path }).toString()}`
  },

  /**
   * 发送消息（SSE 流式）
   *
   * 经原生 fetch 拉取流，返回可读流 reader 由调用方逐行解析。
   *
   * @param uuid Agent 发布 UUID
   * @param visitorId 访客标识
   * @param sessionId 对话主键
   * @param content 消息内容
   * @param attachments 用户附件（path 由服务端重新校验）
   * @param signal 中断信号
   * @returns 可读流 reader
   */
  async sendStream(
    uuid: string,
    visitorId: string,
    sessionId: number,
    content: string,
    attachments: SessionAttachment[],
    signal?: AbortSignal
  ): Promise<ReadableStreamDefaultReader<Uint8Array> | null> {
    const response = await fetch(`${BASE}/chat/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, visitorId, sessionId, content, attachments }),
      signal
    })
    if (!response.ok || !response.body) {
      throw new Error(`请求失败，HTTP ${response.status}`)
    }
    return response.body.getReader()
  },

  /**
   * 断线续传（SSE 流式）
   *
   * 携带 msgId（助手消息 ID）+ 已收到的 lastEventId，从断点之后继续读取结果流。
   *
   * @param msgId 助手消息主键
   * @param lastEventId 最后收到的事件 ID
   * @param signal 中断信号
   * @returns 可读流 reader
   */
  async resumeStream(
    msgId: number,
    lastEventId?: string,
    signal?: AbortSignal
  ): Promise<ReadableStreamDefaultReader<Uint8Array> | null> {
    const params = new URLSearchParams({ msgId: String(msgId) })
    if (lastEventId) params.set('lastEventId', lastEventId)
    const response = await fetch(`${BASE}/chat/resume?${params.toString()}`, { method: 'POST', signal })
    if (!response.ok || !response.body) {
      throw new Error(`请求失败，HTTP ${response.status}`)
    }
    return response.body.getReader()
  },

  /**
   * 主动终止会话（停止生成）
   *
   * @param sessionId 对话主键
   * @returns 中断结果
   */
  stopStream(sessionId: number): Promise<Response<string>> {
    return request({
      url: '/chat/stop',
      method: 'post',
      params: { sessionId }
    })
  }
}
