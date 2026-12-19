/**
 * @fileoverview SupplierModel 类型定义
 * @description 实体、查询与表单类型，对应后端 SupplierModel
 * @author xuxueli 2026-11-22
 */

/** 上下文窗口默认值（100 万 Token），与 Desk 保持一致 */
export const CONTEXT_WINDOW_DEFAULT = 1_000_000

/** 模型标签：推理 / 多模态（与 Desk MODEL_TAGS 对齐） */
export const MODEL_TAGS = ['reasoning', 'multimodal'] as const
export type ModelTag = (typeof MODEL_TAGS)[number]

/** 各标签适用的模型类型编码 */
export const MODEL_TAG_TYPES: Readonly<Record<ModelTag, readonly number[]>> = {
  reasoning: [0],
  multimodal: [0, 1, 2]
}

/** 标签是否适用于指定模型类型 */
export function isModelTagApplicable(tag: ModelTag, type?: number): boolean {
  return type == null ? tag === 'multimodal' : MODEL_TAG_TYPES[tag].includes(type)
}

/** 归一标签：仅保留合法且适用于当前模型类型的标签，按固定顺序输出 */
export function normalizeModelTags(tags: readonly string[] | undefined, type?: number): ModelTag[] {
  return MODEL_TAGS.filter((tag) => (tags ?? []).includes(tag) && isModelTagApplicable(tag, type))
}

/** 可用于会话的模型类型：0-会话 */
export function isChatModelType(type?: number): boolean {
  return type === 0
}

/** 供应商模型实体（对应后端 SupplierModel） */
export interface SupplierModel {
  /** 主键 */
  id?: number
  /** 供应商 ID */
  supplierId?: number
  /** 模型标识 */
  model?: string
  /** 类型：0-会话、1-嵌入、2-文生图 */
  type?: number
  /** 模型标签（推理 / 多模态） */
  tags?: ModelTag[]
  /** 上下文窗口（Token） */
  contextWindow?: number
  [key: string]: unknown
}

/** 搜索栏查询参数（含分页，前端表单形态） */
export interface SupplierModelQuery {
  /** 当前页码 */
  pageNum: number
  /** 每页条数 */
  pageSize: number
  /** 供应商 ID */
  supplierId: number
  /** 模型标识，模糊匹配 */
  model?: string
  /** 类型筛选，-1 表示全部 */
  type?: number
}

/** 新增/修改表单：复用实体中的可编辑字段 */
export type SupplierModelForm = Pick<SupplierModel, 'id' | 'supplierId' | 'model' | 'type' | 'tags' | 'contextWindow'>

/** 远程模型（自动导入） */
export interface RemoteModel {
  /** 远程模型标识 */
  modelId?: string
  /** 是否已导入当前供应商 */
  imported?: boolean
}
