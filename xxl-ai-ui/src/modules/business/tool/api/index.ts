/**
 * @fileoverview 内置工具 API
 * @description 扩展中心「内置工具」只读目录接口，方法名与后端 BuiltinToolController 对齐
 * @author xxl-ai 2026-11-29
 */
import { request } from '@/utils/request'
import type { BuiltinTool } from '../types'
import type { Response } from '@/types'

/** 内置工具 API，调用方式：builtinToolApi.catalog() */
export const builtinToolApi = {
  /**
   * 查询内置工具目录
   *
   * @returns 内置工具清单（按分类顺序下发）
   */
  catalog(): Promise<Response<BuiltinTool[]>> {
    return request({
      url: '/tool/catalog',
      method: 'get'
    })
  }
}
