/*
 * 编辑器状态缓存：按宿主键跨组件卸载保留编辑历史与滚动位置。
 * @author xuxueli 2026-12-05
 */

/* 跨卸载保留的编辑状态：序列化历史 + 滚动位置 */
export interface CachedEditorState {
  json: unknown
  scrollTop: number
}

/* 缓存上限：只保留最近编辑的 10 篇笔记，超出后淘汰最久未编辑的条目 */
const HISTORY_CACHE_LIMIT = 10

/* 编辑状态缓存：键由宿主提供（笔记为绝对路径），模块级存储以跨组件卸载保留 */
const historyCache = new Map<string, CachedEditorState>()

/* 读取缓存：不调整顺序，淘汰顺序始终按最近编辑时间 */
export function readCachedState(key: string): CachedEditorState | null {
  return historyCache.get(key) ?? null
}

/* 写入缓存：新写入或再次编辑的条目移到末尾，并按上限淘汰最久未编辑的条目 */
export function writeCachedState(key: string, state: CachedEditorState): void {
  historyCache.delete(key)
  historyCache.set(key, state)
  if (historyCache.size <= HISTORY_CACHE_LIMIT) {
    return
  }
  const oldest = historyCache.keys().next().value
  if (oldest !== undefined) {
    historyCache.delete(oldest)
  }
}
