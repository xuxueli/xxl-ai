/*
 * 知识库域公共契约出口。
 * @author xuxueli 2026-12-13
 */

export type { KnowledgeApi } from './api'
export {
  CHUNK_OVERLAP_MAX,
  CHUNK_OVERLAP_MIN,
  CHUNK_SIZE_MAX,
  CHUNK_SIZE_MIN,
  DEFAULT_CHUNK_OVERLAP,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_TOP_K,
  KNOWLEDGE_CONTEXT_MAX_CHARS,
  KNOWLEDGE_DESCRIPTION_MAX_CHARS,
  KNOWLEDGE_DOC_EXTENSIONS,
  KNOWLEDGE_DOC_NAME_MAX_CHARS,
  KNOWLEDGE_DOC_STATUS,
  KNOWLEDGE_HIT_TEXT_MAX,
  KNOWLEDGE_MAX_CONTENT_CHARS,
  KNOWLEDGE_MAX_FILE_BYTES,
  KNOWLEDGE_NAME_MAX_CHARS,
  TOP_K_MAX,
  TOP_K_MIN
} from './contracts'
export type {
  KnowledgeBaseDTO,
  KnowledgeBaseSaveInput,
  KnowledgeDegrade,
  KnowledgeDocDTO,
  KnowledgeDocDetailDTO,
  KnowledgeDocFile,
  KnowledgeDocUpdateInput,
  KnowledgeHit,
  KnowledgeRetrieval,
  KnowledgeUploadFailure,
  KnowledgeUploadResult,
  KnowledgeVectorizeResult
} from './contracts'
export { KNOWLEDGE_IPC } from './ipc'
