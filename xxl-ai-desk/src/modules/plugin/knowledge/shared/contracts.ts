/*
 * 知识库域跨进程契约：知识库 / 文档 / 分块存储与检索结果。
 * @author xuxueli 2026-12-13
 */

/* 文档处理状态：未处理 / 已向量化 / 失败 */
export const KNOWLEDGE_DOC_STATUS = {
  unprocessed: 0,
  vectorized: 1,
  failed: 2
} as const

/* 单文件大小上限（字节，与云版一致） */
export const KNOWLEDGE_MAX_FILE_BYTES = 20 * 1024 * 1024
/* 单文档解析后正文上限（字符，与云版一致） */
export const KNOWLEDGE_MAX_CONTENT_CHARS = 2_000_000
/* 事件中单个命中片段的展示上限（字符） */
export const KNOWLEDGE_HIT_TEXT_MAX = 4000
/* 注入模型上下文的命中正文总上限（字符） */
export const KNOWLEDGE_CONTEXT_MAX_CHARS = 8000

/* 分片参数默认值（与云版一致） */
export const DEFAULT_CHUNK_SIZE = 500
export const DEFAULT_CHUNK_OVERLAP = 50
export const DEFAULT_TOP_K = 5

/* 名称 / 描述长度上限 */
export const KNOWLEDGE_NAME_MAX_CHARS = 100
export const KNOWLEDGE_DESCRIPTION_MAX_CHARS = 500
/* 文档名称长度上限（与云版一致） */
export const KNOWLEDGE_DOC_NAME_MAX_CHARS = 200

/* 分片参数取值范围 */
export const CHUNK_SIZE_MIN = 100
export const CHUNK_SIZE_MAX = 2000
export const CHUNK_OVERLAP_MIN = 0
export const CHUNK_OVERLAP_MAX = 499
export const TOP_K_MIN = 1
export const TOP_K_MAX = 20

/* 允许的文档扩展名（无点号，云版同款） */
export const KNOWLEDGE_DOC_EXTENSIONS = ['md', 'txt', 'doc', 'docx', 'ppt', 'pptx', 'pdf'] as const

/* 知识库 */
export interface KnowledgeBaseDTO {
  /* 主键 */
  id: number
  /* 名称 */
  name: string
  /* 描述 */
  description: string
  /* 嵌入模型供应商主键 */
  embedProviderId: number
  /* 嵌入模型 ID */
  embedModelId: string
  /* 分片大小（字符） */
  chunkSize: number
  /* 分片重叠（字符） */
  chunkOverlap: number
  /* 检索数量 */
  topK: number
  /* 文档数（列表派生，不落库） */
  docCount: number
  /* 创建时间（ISO） */
  addTime: string
  /* 更新时间（ISO） */
  updateTime: string
}

/* 保存知识库入参 */
export interface KnowledgeBaseSaveInput {
  /* 主键（空表示新建） */
  id?: number
  name?: string
  description?: string
  embedProviderId?: number
  embedModelId?: string
  chunkSize?: number
  chunkOverlap?: number
  topK?: number
}

/* 知识文档 */
export interface KnowledgeDocDTO {
  /* 主键 */
  id: number
  /* 所属知识库 */
  baseId: number
  /* 文档名称（不含扩展名，扩展名见 fileType） */
  name: string
  /* 文件类型（扩展名，无点号） */
  fileType: string
  /* 分片数 */
  chunkCount: number
  /* 状态：0 未处理 / 1 已向量化 / 2 失败 */
  status: number
  /* 创建时间（ISO） */
  addTime: string
  /* 更新时间（ISO） */
  updateTime: string
}

/* 文档详情：包含解析后的正文 */
export interface KnowledgeDocDetailDTO extends KnowledgeDocDTO {
  /* 解析后的 Markdown 正文 */
  content: string
}

/* 编辑文档入参：缺省字段沿用已存值 */
export interface KnowledgeDocUpdateInput {
  /* 文档名称 */
  name?: string
  /* 文档正文 */
  content?: string
}

/* 批量上传失败项 */
export interface KnowledgeUploadFailure {
  /* 文件名 */
  name: string
  /* 失败原因 */
  message: string
}

/* 批量上传结果 */
export interface KnowledgeUploadResult {
  /* 成功入库文档 */
  docs: KnowledgeDocDTO[]
  /* 失败明细 */
  failed: KnowledgeUploadFailure[]
}

/* 全库向量化结果 */
export interface KnowledgeVectorizeResult {
  /* 成功文档数 */
  success: number
  /* 失败文档数 */
  failed: number
}

/* 下载结果：源文件路径 + 原始文件名 */
export interface KnowledgeDocFile {
  /* 知识库目录内的原文件路径 */
  path: string
  /* 另存为默认文件名（含扩展名） */
  name: string
}

/* 检索命中片段 */
export interface KnowledgeHit {
  /* 知识库主键 */
  baseId: number
  /* 知识库名称 */
  baseName: string
  /* 文档主键 */
  docId: number
  /* 文档名称 */
  docName: string
  /* 分片序号 */
  chunkIndex: number
  /* 余弦相似度 */
  score: number
  /* 分片正文 */
  text: string
}

/* 检索降级：单个知识库不可用时不影响其它库 */
export interface KnowledgeDegrade {
  /* 失败的知识库名称 */
  baseName: string
  /* 可读的失败原因 */
  message: string
}

/* 检索结果（Harness 端口返回值） */
export interface KnowledgeRetrieval {
  hits: KnowledgeHit[]
  degraded: KnowledgeDegrade[]
}
