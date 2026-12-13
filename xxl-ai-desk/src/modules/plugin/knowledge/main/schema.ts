/*
 * 知识库表结构：知识库、知识文档与向量分块。
 * @author xuxueli 2026-12-13
 */

import { blob, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/* 知识库 */
export const knowledgeBaseTable = sqliteTable('desk_knowledge_base', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().default(''),
  description: text('description').notNull().default(''),
  embedProviderId: integer('embed_provider_id').notNull().default(0), /* 嵌入模型供应商 */
  embedModelId: text('embed_model_id').notNull().default(''), /* 嵌入模型 ID */
  chunkSize: integer('chunk_size').notNull().default(500), /* 分片大小（字符） */
  chunkOverlap: integer('chunk_overlap').notNull().default(50), /* 分片重叠（字符） */
  topK: integer('top_k').notNull().default(5), /* 检索数量 */
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* 知识文档 */
export const knowledgeDocTable = sqliteTable('desk_knowledge_doc', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  baseId: integer('base_id').notNull(),
  name: text('name').notNull().default(''), /* 文档名称（不含扩展名） */
  content: text('content').notNull().default(''), /* 解析后的正文 */
  fileType: text('file_type').notNull().default(''), /* 扩展名（无点号） */
  chunkCount: integer('chunk_count').notNull().default(0),
  status: integer('status').notNull().default(0), /* 0 未处理 / 1 已向量化 / 2 失败 */
  addTime: text('add_time').notNull().default(''),
  updateTime: text('update_time').notNull().default('')
})

/* 知识分块：正文 + Float32 向量 */
export const knowledgeChunkTable = sqliteTable('desk_knowledge_chunk', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  baseId: integer('base_id').notNull(),
  docId: integer('doc_id').notNull(),
  chunkIndex: integer('chunk_index').notNull().default(0),
  content: text('content').notNull().default(''),
  embedding: blob('embedding').notNull(), /* Float32Array 原始字节 */
  embeddingDim: integer('embedding_dim').notNull().default(0),
  addTime: text('add_time').notNull().default('')
})
