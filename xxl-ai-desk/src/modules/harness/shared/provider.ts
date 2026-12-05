/*
 * 供应商运行时配置：主进程解密后交给 Harness / 运行时进程，两处共用同一份字段定义。
 *
 * @author xuxueli 2026-12-06
 */

import type { ModelDescriptor } from '@modules/common/shared/model'

/* 运行时供应商配置（与 Pi Models 构建入参一致） */
export interface ProviderModelConfig {
  /* 供应商主键 */
  id: number
  /* 供应商名 */
  name: string
  /* 接口基址 */
  baseUrl: string
  /* 解密后的访问密钥 */
  apiKey: string
  /* 附加请求头 */
  headers: Record<string, string>
  /* 可选模型列表 */
  models: ModelDescriptor[]
  /* 关联会话 ID（供 {session} 占位替换） */
  sessionId?: number
}

/* Harness 侧供应商配置：比运行时多一个启用标记 */
export interface HarnessProviderConfig extends ProviderModelConfig {
  /* 是否启用（停用的供应商不可用于运行） */
  enabled: boolean
}
