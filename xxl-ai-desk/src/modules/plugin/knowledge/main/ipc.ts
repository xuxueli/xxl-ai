/*
 * 知识库域 IPC 注册：知识库 / 文档 CRUD、上传、向量化与下载。
 * @author xuxueli 2026-12-13
 */

import type { IpcContext } from '@modules/common/main/ipc'
import { registerLocalFileRoot } from '@modules/common/main/utils/localFileRoots'
import { getKnowledgeDir } from '@modules/common/main/config/paths'
import { KNOWLEDGE_IPC, type KnowledgeBaseSaveInput, type KnowledgeDocUpdateInput } from '../shared'
import { listKnowledgeBases, removeKnowledgeBase, saveKnowledgeBase } from './knowledgeBaseService'
import { searchKnowledgeBase } from './retrievalService'
import {
  getKnowledgeDocDetail,
  knowledgeDocFile,
  listKnowledgeDocs,
  openKnowledgeBaseDir,
  removeKnowledgeDocs,
  updateKnowledgeDoc,
  uploadKnowledgeDocs,
  vectorizeKnowledgeBase,
  vectorizeKnowledgeDoc
} from './knowledgeDocService'

export function registerKnowledgeIpc(ipc: IpcContext): void {
  /* 知识库根目录登记为本地文件根：支持 desk-file 预览与系统另存为 */
  registerLocalFileRoot('knowledge', getKnowledgeDir)
  ipc.handle(KNOWLEDGE_IPC.listBases, () => listKnowledgeBases())
  ipc.handle(KNOWLEDGE_IPC.saveBase, (_event, input: KnowledgeBaseSaveInput) =>
    saveKnowledgeBase(input)
  )
  ipc.handle(KNOWLEDGE_IPC.removeBase, (_event, id: number) => removeKnowledgeBase(id))
  ipc.handle(KNOWLEDGE_IPC.listDocs, (_event, baseId: number) => listKnowledgeDocs(baseId))
  ipc.handle(KNOWLEDGE_IPC.uploadDocs, (_event, baseId: number) => uploadKnowledgeDocs(baseId))
  ipc.handle(KNOWLEDGE_IPC.removeDocs, (_event, baseId: number, ids: number[]) =>
    removeKnowledgeDocs(baseId, ids)
  )
  ipc.handle(KNOWLEDGE_IPC.loadDoc, (_event, baseId: number, docId: number) =>
    getKnowledgeDocDetail(baseId, docId)
  )
  ipc.handle(
    KNOWLEDGE_IPC.updateDoc,
    (_event, baseId: number, docId: number, input: KnowledgeDocUpdateInput) =>
      updateKnowledgeDoc(baseId, docId, input)
  )
  ipc.handle(KNOWLEDGE_IPC.vectorizeDoc, (_event, baseId: number, docId: number) =>
    vectorizeKnowledgeDoc(baseId, docId)
  )
  ipc.handle(KNOWLEDGE_IPC.vectorizeBase, (_event, baseId: number) =>
    vectorizeKnowledgeBase(baseId)
  )
  ipc.handle(KNOWLEDGE_IPC.search, (_event, baseId: number, query: string) =>
    searchKnowledgeBase(baseId, query)
  )
  ipc.handle(KNOWLEDGE_IPC.downloadDoc, (_event, baseId: number, docId: number) =>
    knowledgeDocFile(baseId, docId)
  )
  ipc.handle(KNOWLEDGE_IPC.openBaseDir, (_event, baseId: number) =>
    openKnowledgeBaseDir(baseId)
  )
}
