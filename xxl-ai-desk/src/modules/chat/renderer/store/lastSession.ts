/*
 * 最后会话记忆：localStorage 读写最近打开的会话 id，供下次启动默认定位
 * @author xuxueli 2026-10-25
 */

import { STORAGE_KEYS } from '@modules/common/renderer/config/storageKeys'

/* 读取最近打开的会话 id（无记录或读写异常时返回 0） */
export function readLastSessionId(): number {
  try {
    return Number(localStorage.getItem(STORAGE_KEYS.lastSessionId)) || 0
  } catch {
    return 0
  }
}

/* 记录最近打开的会话 id（0 不覆盖已有记录） */
export function writeLastSessionId(id: number): void {
  if (!id) {
    return
  }
  try {
    localStorage.setItem(STORAGE_KEYS.lastSessionId, String(id))
  } catch {
    /* 存储不可用时忽略，启动时回落到最近更新的会话 */
  }
}

/* 清除最近打开的会话记录（仅当记录与待删除会话一致时） */
export function clearLastSessionId(id: number): void {
  if (readLastSessionId() !== id) {
    return
  }
  try {
    localStorage.removeItem(STORAGE_KEYS.lastSessionId)
  } catch {
    /* 存储不可用时忽略 */
  }
}
