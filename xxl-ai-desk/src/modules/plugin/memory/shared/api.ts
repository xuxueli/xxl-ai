/*
 * 长期记忆域 preload API 契约。
 * @author xuxueli 2026-12-05
 */

import type { MemoryDTO, MemorySaveInput } from './contracts'

export interface MemoryApi {
  list(): Promise<MemoryDTO[]>
  save(input: MemorySaveInput): Promise<MemoryDTO>
}
