/*
 * 知识库域 preload API 片段。
 * @author xuxueli 2026-12-13
 */

import { ipcRenderer } from 'electron'
import type { KnowledgeApi } from '../shared/api'
import { KNOWLEDGE_IPC } from '../shared/ipc'

export const knowledgeApi: KnowledgeApi = {
  listBases: () => ipcRenderer.invoke(KNOWLEDGE_IPC.listBases),
  saveBase: (input) => ipcRenderer.invoke(KNOWLEDGE_IPC.saveBase, input),
  removeBase: (id) => ipcRenderer.invoke(KNOWLEDGE_IPC.removeBase, id),
  listDocs: (baseId) => ipcRenderer.invoke(KNOWLEDGE_IPC.listDocs, baseId),
  uploadDocs: (baseId) => ipcRenderer.invoke(KNOWLEDGE_IPC.uploadDocs, baseId),
  removeDocs: (baseId, ids) => ipcRenderer.invoke(KNOWLEDGE_IPC.removeDocs, baseId, ids),
  loadDoc: (baseId, docId) => ipcRenderer.invoke(KNOWLEDGE_IPC.loadDoc, baseId, docId),
  updateDoc: (baseId, docId, input) =>
    ipcRenderer.invoke(KNOWLEDGE_IPC.updateDoc, baseId, docId, input),
  vectorizeDoc: (baseId, docId) => ipcRenderer.invoke(KNOWLEDGE_IPC.vectorizeDoc, baseId, docId),
  vectorizeBase: (baseId) => ipcRenderer.invoke(KNOWLEDGE_IPC.vectorizeBase, baseId),
  search: (baseId, query) => ipcRenderer.invoke(KNOWLEDGE_IPC.search, baseId, query),
  downloadDoc: (baseId, docId) => ipcRenderer.invoke(KNOWLEDGE_IPC.downloadDoc, baseId, docId),
  openBaseDir: (baseId) => ipcRenderer.invoke(KNOWLEDGE_IPC.openBaseDir, baseId)
}
