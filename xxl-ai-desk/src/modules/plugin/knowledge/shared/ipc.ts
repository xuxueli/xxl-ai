/*
 * 知识库域 IPC 通道。
 * @author xuxueli 2026-12-13
 */

export const KNOWLEDGE_IPC = {
  listBases: 'desk:knowledge:list-bases',
  saveBase: 'desk:knowledge:save-base',
  removeBase: 'desk:knowledge:remove-base',
  listDocs: 'desk:knowledge:list-docs',
  uploadDocs: 'desk:knowledge:upload-docs',
  removeDocs: 'desk:knowledge:remove-docs',
  loadDoc: 'desk:knowledge:load-doc',
  updateDoc: 'desk:knowledge:update-doc',
  vectorizeDoc: 'desk:knowledge:vectorize-doc',
  vectorizeBase: 'desk:knowledge:vectorize-base',
  search: 'desk:knowledge:search',
  downloadDoc: 'desk:knowledge:download-doc',
  openBaseDir: 'desk:knowledge:open-base-dir'
} as const
