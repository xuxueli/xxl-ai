/*
 * Agent 域 preload API 契约。
 * @author xuxueli 2026-11-07
 */

import type { AgentDTO, AgentSaveInput } from './contracts'

export interface AgentApi {
  /* Agent 配置 */
  list(): Promise<AgentDTO[]>
  save(input: AgentSaveInput): Promise<AgentDTO>
  remove(id: number): Promise<void>
}
