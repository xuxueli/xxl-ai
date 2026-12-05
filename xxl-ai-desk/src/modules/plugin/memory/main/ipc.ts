/*
 * 长期记忆域 IPC 注册：列表与手动保存。
 * @author xuxueli 2026-12-05
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { MEMORY_IPC } from '../shared/ipc'
import { listMemories, pruneOrphanMemories, updateMemoryContent } from './memoryService'

export function registerMemoryIpc(ipc: IpcContext): void {
  /* 启动时先清理项目已不存在的旧记忆 */
  pruneOrphanMemories()
  ipc.handle(MEMORY_IPC.list, () => listMemories())
  ipc.handle(MEMORY_IPC.save, (_event, input) => updateMemoryContent(input))
}
