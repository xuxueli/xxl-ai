/*
 * knowledge 模块主进程公共出口（仅暴露跨模块调用方使用的能力）。
 * @author xuxueli 2026-12-13
 */

export { listKnowledgeBaseIds } from './knowledgeBaseService'
export { retrieveKnowledge } from './retrievalService'
export { ensureDefaultKnowledgeBase } from './seed'
