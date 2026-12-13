/*
 * 知识库域 preload API 契约。
 * @author xuxueli 2026-12-13
 */

import type {
  KnowledgeBaseDTO,
  KnowledgeBaseSaveInput,
  KnowledgeDocDTO,
  KnowledgeDocDetailDTO,
  KnowledgeDocFile,
  KnowledgeDocUpdateInput,
  KnowledgeHit,
  KnowledgeUploadResult,
  KnowledgeVectorizeResult
} from './contracts'

export interface KnowledgeApi {
  /* 知识库列表（含文档数） */
  listBases(): Promise<KnowledgeBaseDTO[]>
  /* 新建 / 编辑知识库 */
  saveBase(input: KnowledgeBaseSaveInput): Promise<KnowledgeBaseDTO>
  /* 删除知识库（级联文档、分块与文件目录） */
  removeBase(id: number): Promise<void>
  /* 指定知识库的文档列表 */
  listDocs(baseId: number): Promise<KnowledgeDocDTO[]>
  /* 系统文件选择框批量上传 */
  uploadDocs(baseId: number): Promise<KnowledgeUploadResult>
  /* 删除文档（级联分块与原文件） */
  removeDocs(baseId: number, ids: number[]): Promise<void>
  /* 读取文档详情（含正文） */
  loadDoc(baseId: number, docId: number): Promise<KnowledgeDocDetailDTO>
  /* 修改文档名称 / 正文 */
  updateDoc(
    baseId: number,
    docId: number,
    input: KnowledgeDocUpdateInput
  ): Promise<KnowledgeDocDTO>
  /* 单文档向量化 */
  vectorizeDoc(baseId: number, docId: number): Promise<KnowledgeDocDTO>
  /* 全库向量化 */
  vectorizeBase(baseId: number): Promise<KnowledgeVectorizeResult>
  /* 向量检测：按问题检索命中片段 */
  search(baseId: number, query: string): Promise<KnowledgeHit[]>
  /* 下载原文件信息（渲染层转系统另存为） */
  downloadDoc(baseId: number, docId: number): Promise<KnowledgeDocFile>
  /* 打开知识库本地目录 */
  openBaseDir(baseId: number): Promise<void>
}
