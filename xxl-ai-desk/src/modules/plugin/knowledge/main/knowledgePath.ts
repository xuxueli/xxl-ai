/*
 * 知识库文件路径：数据目录下 knowledge/{baseId}/{docId}.{ext}。
 * @author xuxueli 2026-12-13
 */

import { mkdirSync } from 'fs'
import { join } from 'path'
import { getKnowledgeDir } from '@modules/common/main/config/paths'

/* 知识库根目录 */
export function knowledgeRoot(): string {
  return getKnowledgeDir()
}

/* 指定知识库的目录 */
export function baseDir(baseId: number): string {
  return join(knowledgeRoot(), String(baseId))
}

/* 确保知识库目录存在 */
export function ensureBaseDir(baseId: number): string {
  const dir = baseDir(baseId)
  mkdirSync(dir, { recursive: true })
  return dir
}

/* 文档原文件路径 */
export function docFile(baseId: number, docId: number, fileType: string): string {
  return join(baseDir(baseId), `${docId}.${fileType}`)
}

/* 上传临时目录（解析成功后移动到知识库目录） */
export function uploadTmpDir(): string {
  const dir = join(knowledgeRoot(), '.tmp')
  mkdirSync(dir, { recursive: true })
  return dir
}
