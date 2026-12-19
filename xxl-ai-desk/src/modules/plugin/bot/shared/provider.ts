/*
 * Bot 运行时模型配置：Bot Worker 只消费该结构，不依赖 Harness。
 * @author xuxueli 2026-12-13
 */

import type { ModelDescriptor } from '@modules/common/shared/model'

/* 供应商运行时配置 */
export interface BotProviderConfig {
  id: number
  name: string
  baseUrl: string
  apiKey: string
  headers: Record<string, string>
  models: ModelDescriptor[]
  /* 请求头 {session} 占位替换值；Bot 自身模型固定使用 1 */
  sessionId?: number
}
