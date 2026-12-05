/*
 * memory 模块跨进程公共契约出口。
 * @author xuxueli 2026-12-05
 */

export type { MemoryApi } from './api'
export { MEMORY_MAX_CHARS, MEMORY_REFRESH_MS } from './contracts'
export type { MemoryDTO, MemorySaveInput, MemoryState } from './contracts'
