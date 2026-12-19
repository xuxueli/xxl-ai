/*
 * Harness Worker 公共出口：提供跨应用共用的 Pi 模型适配（模型构建与调用）。
 * 仅暴露模型适配能力，不暴露会话 Loop / 工具 / MCP 等运行时装配，调用方 Worker 进程与 Loop 保持独立。
 * @author xuxueli 2026-12-19
 */

export { buildModels } from './model/build'
export { completeText, resolveModel, textOf } from './model/invoke'
