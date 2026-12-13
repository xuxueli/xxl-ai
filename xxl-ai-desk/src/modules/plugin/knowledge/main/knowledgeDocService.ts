/*
 * 知识文档服务：上传解析、列表、删除、向量化与下载。
 * @author xuxueli 2026-12-13
 */

import { randomUUID } from 'crypto'
import { copyFile, rename, rm, stat } from 'fs/promises'
import { basename, extname, join } from 'path'
import { dialog, shell } from 'electron'
import { and, eq, inArray } from 'drizzle-orm'
import { getDb } from '@modules/common/main/db'
import { t } from '@modules/common/main/i18n'
import {
  KNOWLEDGE_DOC_EXTENSIONS,
  KNOWLEDGE_DOC_NAME_MAX_CHARS,
  KNOWLEDGE_DOC_STATUS,
  KNOWLEDGE_MAX_CONTENT_CHARS,
  KNOWLEDGE_MAX_FILE_BYTES,
  type KnowledgeDocDTO,
  type KnowledgeDocDetailDTO,
  type KnowledgeDocFile,
  type KnowledgeDocUpdateInput,
  type KnowledgeUploadResult,
  type KnowledgeVectorizeResult
} from '../shared'
import { knowledgeChunkTable, knowledgeDocTable } from './schema'
import { getKnowledgeBaseRow } from './knowledgeBaseService'
import { docFile, ensureBaseDir, uploadTmpDir } from './knowledgePath'
import { parseDocument } from './documentParse'
import { splitContent } from './chunk'
import { embedTexts, encodeVector, resolveEmbeddingConfig } from './embedding'

type DocRow = typeof knowledgeDocTable.$inferSelect

/* 扩展名（无点号、小写） */
function fileTypeOf(path: string): string {
  return extname(path).replace(/^\./, '').toLowerCase()
}

/* 去掉文档名末尾的文件后缀 */
function stripDocSuffix(name: string, fileType: string): string {
  const suffix = `.${fileType}`.toLowerCase()
  return name.toLowerCase().endsWith(suffix) ? name.slice(0, -suffix.length) : name
}

/* 上传文件名 → 文档名称：去扩展名、空名回落、超长截断 */
function docNameOf(source: string): string {
  const name = basename(source, extname(source)).trim()
  return (name || t('knowledge.doc')).slice(0, KNOWLEDGE_DOC_NAME_MAX_CHARS)
}

/* 是否为知识库允许的文档类型 */
function isKnowledgeDoc(path: string): boolean {
  return (KNOWLEDGE_DOC_EXTENSIONS as readonly string[]).includes(fileTypeOf(path))
}

/* 行 → DTO（不含正文） */
function toDocDTO(row: DocRow): KnowledgeDocDTO {
  return {
    id: row.id,
    baseId: row.baseId,
    name: row.name,
    fileType: row.fileType,
    chunkCount: row.chunkCount,
    status: row.status,
    addTime: row.addTime,
    updateTime: row.updateTime
  }
}

/* 读取文档行 */
export function getKnowledgeDocRow(baseId: number, docId: number): DocRow | null {
  const row = getDb()
    .select()
    .from(knowledgeDocTable)
    .where(and(eq(knowledgeDocTable.id, docId), eq(knowledgeDocTable.baseId, baseId)))
    .get()
  return row ?? null
}

/* 指定知识库的文档列表 */
export function listKnowledgeDocs(baseId: number): KnowledgeDocDTO[] {
  if (!getKnowledgeBaseRow(baseId)) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  return getDb()
    .select()
    .from(knowledgeDocTable)
    .where(eq(knowledgeDocTable.baseId, baseId))
    .orderBy(knowledgeDocTable.id)
    .all()
    .map(toDocDTO)
}

/* 文档详情：包含解析后的正文 */
export function getKnowledgeDocDetail(baseId: number, docId: number): KnowledgeDocDetailDTO {
  const doc = getKnowledgeDocRow(baseId, docId)
  if (!doc) {
    throw new Error(t('knowledge.error.docMissing'))
  }
  return { ...toDocDTO(doc), content: doc.content }
}

/* 编辑文档：正文变化时清空旧向量并回到未处理 */
export function updateKnowledgeDoc(
  baseId: number,
  docId: number,
  input: KnowledgeDocUpdateInput
): KnowledgeDocDTO {
  const doc = getKnowledgeDocRow(baseId, docId)
  if (!doc) {
    throw new Error(t('knowledge.error.docMissing'))
  }
  /* 名称统一不含扩展名：用户误带后缀时剥离，下载时再由 fileType 补回 */
  const name = stripDocSuffix((input.name ?? doc.name).trim(), doc.fileType)
  if (!name) {
    throw new Error(t('knowledge.error.docNameRequired'))
  }
  if (name.length > KNOWLEDGE_DOC_NAME_MAX_CHARS) {
    throw new Error(
      t('knowledge.error.docNameTooLong', [KNOWLEDGE_DOC_NAME_MAX_CHARS])
    )
  }
  const content = input.content ?? doc.content
  if (!content.trim()) {
    throw new Error(t('knowledge.error.contentRequired'))
  }
  if (content.length > KNOWLEDGE_MAX_CONTENT_CHARS) {
    throw new Error(
      t('knowledge.error.contentTooLarge', [name, String(KNOWLEDGE_MAX_CONTENT_CHARS)])
    )
  }
  const contentChanged = content !== doc.content
  const now = new Date().toISOString()
  getDb().transaction((tx) => {
    if (contentChanged) {
      tx.delete(knowledgeChunkTable).where(eq(knowledgeChunkTable.docId, docId)).run()
    }
    tx.update(knowledgeDocTable)
      .set({
        name,
        content,
        updateTime: now,
        ...(contentChanged
          ? {
              chunkCount: 0,
              status: KNOWLEDGE_DOC_STATUS.unprocessed
            }
          : {})
      })
      .where(eq(knowledgeDocTable.id, docId))
      .run()
  })
  return toDocDTO(getKnowledgeDocRow(baseId, docId)!)
}

/* 标记文档向量化失败 */
function markFailed(docId: number): void {
  const now = new Date().toISOString()
  getDb().transaction((tx) => {
    tx.delete(knowledgeChunkTable).where(eq(knowledgeChunkTable.docId, docId)).run()
    tx.update(knowledgeDocTable)
      .set({ status: KNOWLEDGE_DOC_STATUS.failed, chunkCount: 0, updateTime: now })
      .where(eq(knowledgeDocTable.id, docId))
      .run()
  })
}

/* 上传单个文件：临时落盘 → 解析 → 入库 → 移动到知识库目录 */
async function uploadOne(baseId: number, source: string): Promise<KnowledgeDocDTO> {
  const fileType = fileTypeOf(source)
  if (!isKnowledgeDoc(source)) {
    throw new Error(t('knowledge.error.fileTypeUnsupported', [basename(source)]))
  }
  const info = await stat(source)
  if (!info.isFile()) {
    throw new Error(t('knowledge.error.fileMissing', [basename(source)]))
  }
  if (info.size > KNOWLEDGE_MAX_FILE_BYTES) {
    throw new Error(
      t('knowledge.error.fileTooLarge', [basename(source), String(KNOWLEDGE_MAX_FILE_BYTES)])
    )
  }
  const temp = join(uploadTmpDir(), `${randomUUID()}.${fileType}`)
  try {
    await copyFile(source, temp)
    const content = await parseDocument(temp, fileType)
    if (!content) {
      throw new Error(t('knowledge.error.emptyContent', [basename(source)]))
    }
    if (content.length > KNOWLEDGE_MAX_CONTENT_CHARS) {
      throw new Error(
        t('knowledge.error.contentTooLarge', [basename(source), String(KNOWLEDGE_MAX_CONTENT_CHARS)])
      )
    }
    const now = new Date().toISOString()
    const db = getDb()
    const inserted = db
      .insert(knowledgeDocTable)
      .values({
        baseId,
        name: docNameOf(source),
        content,
        fileType,
        chunkCount: 0,
        status: KNOWLEDGE_DOC_STATUS.unprocessed,
        addTime: now,
        updateTime: now
      })
      .run()
    const docId = Number(inserted.lastInsertRowid)
    try {
      ensureBaseDir(baseId)
      await rename(temp, docFile(baseId, docId, fileType))
    } catch {
      /* 移动失败回滚文档记录，避免出现指向不存在文件的文档 */
      db.delete(knowledgeDocTable).where(eq(knowledgeDocTable.id, docId)).run()
      throw new Error(t('knowledge.error.fileSaveFailed', [basename(source)]))
    }
    return toDocDTO(getKnowledgeDocRow(baseId, docId)!)
  } finally {
    await rm(temp, { force: true })
  }
}

/* 系统文件选择框批量上传：单文件失败不阻断其它文件 */
export async function uploadKnowledgeDocs(baseId: number): Promise<KnowledgeUploadResult> {
  if (!getKnowledgeBaseRow(baseId)) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  const result = await dialog.showOpenDialog({
    title: t('knowledge.dialog.selectDocs'),
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: t('knowledge.dialog.docFilter'),
        extensions: [...KNOWLEDGE_DOC_EXTENSIONS]
      }
    ]
  })
  if (result.canceled || result.filePaths.length === 0) {
    return { docs: [], failed: [] }
  }
  const docs: KnowledgeDocDTO[] = []
  const failed: KnowledgeUploadResult['failed'] = []
  for (const source of result.filePaths) {
    try {
      docs.push(await uploadOne(baseId, source))
    } catch (error) {
      failed.push({ name: basename(source), message: (error as Error).message })
    }
  }
  return { docs, failed }
}

/* 删除文档：分块 → 原文件 → 记录 */
export async function removeKnowledgeDocs(baseId: number, ids: number[]): Promise<void> {
  if (!getKnowledgeBaseRow(baseId)) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  const targets = getDb()
    .select()
    .from(knowledgeDocTable)
    .where(and(eq(knowledgeDocTable.baseId, baseId), inArray(knowledgeDocTable.id, ids)))
    .all()
  if (targets.length === 0) {
    return
  }
  const docIds = targets.map((row) => row.id)
  getDb().transaction((tx) => {
    tx.delete(knowledgeChunkTable).where(inArray(knowledgeChunkTable.docId, docIds)).run()
    tx.delete(knowledgeDocTable).where(inArray(knowledgeDocTable.id, docIds)).run()
  })
  for (const row of targets) {
    await rm(docFile(baseId, row.id, row.fileType), { force: true })
  }
}

/* 单文档向量化：分片 → 嵌入 → 覆盖写入分块 */
export async function vectorizeKnowledgeDoc(baseId: number, docId: number): Promise<KnowledgeDocDTO> {
  const base = getKnowledgeBaseRow(baseId)
  if (!base) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  const doc = getKnowledgeDocRow(baseId, docId)
  if (!doc) {
    throw new Error(t('knowledge.error.docMissing'))
  }
  if (!doc.content.trim()) {
    markFailed(docId)
    throw new Error(t('knowledge.error.emptyContent', [doc.name]))
  }
  try {
    const config = resolveEmbeddingConfig(base.embedProviderId, base.embedModelId)
    const chunks = splitContent(doc.content, base.chunkSize, base.chunkOverlap)
    if (chunks.length === 0) {
      throw new Error(t('knowledge.error.emptyContent', [doc.name]))
    }
    const vectors = await embedTexts(config, chunks)
    const now = new Date().toISOString()
    getDb().transaction((tx) => {
      tx.delete(knowledgeChunkTable).where(eq(knowledgeChunkTable.docId, docId)).run()
      const rows = chunks.map((content, index) => ({
        baseId,
        docId,
        chunkIndex: index,
        content,
        embedding: encodeVector(vectors[index]),
        embeddingDim: vectors[index].length,
        addTime: now
      }))
      /* 分块可能上千条：分批写入，避免单条 SQL 变量数超限 */
      for (let start = 0; start < rows.length; start += 100) {
        tx.insert(knowledgeChunkTable)
          .values(rows.slice(start, start + 100))
          .run()
      }
      tx.update(knowledgeDocTable)
        .set({ chunkCount: chunks.length, status: KNOWLEDGE_DOC_STATUS.vectorized, updateTime: now })
        .where(eq(knowledgeDocTable.id, docId))
        .run()
    })
    return toDocDTO(getKnowledgeDocRow(baseId, docId)!)
  } catch (error) {
    markFailed(docId)
    throw error
  }
}

/* 全库向量化：逐文档执行，统计成功 / 失败 */
export async function vectorizeKnowledgeBase(baseId: number): Promise<KnowledgeVectorizeResult> {
  const docs = listKnowledgeDocs(baseId)
  let success = 0
  let failed = 0
  for (const doc of docs) {
    try {
      await vectorizeKnowledgeDoc(baseId, doc.id)
      success += 1
    } catch {
      failed += 1
    }
  }
  return { success, failed }
}

/* 下载信息：返回知识库目录内的原文件 */
export async function knowledgeDocFile(baseId: number, docId: number): Promise<KnowledgeDocFile> {
  const doc = getKnowledgeDocRow(baseId, docId)
  if (!doc) {
    throw new Error(t('knowledge.error.docMissing'))
  }
  const path = docFile(baseId, docId, doc.fileType)
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) {
    throw new Error(t('knowledge.error.fileMissing', [doc.name]))
  }
  return { path, name: `${stripDocSuffix(doc.name, doc.fileType)}.${doc.fileType}` }
}

/* 打开知识库本地目录：目录不存在时创建 */
export async function openKnowledgeBaseDir(baseId: number): Promise<void> {
  if (!getKnowledgeBaseRow(baseId)) {
    throw new Error(t('knowledge.error.baseMissing'))
  }
  const error = await shell.openPath(ensureBaseDir(baseId))
  if (error) {
    throw new Error(error)
  }
}
