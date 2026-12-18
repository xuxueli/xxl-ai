/*
 * Harness 主进程公共出口：运行时托管、会话轮次、交互与 MCP 运行期能力。
 * @author xuxueli 2026-11-29
 */

export { configureHarness } from './wiring'
export {
  clearSessionPermissions,
  disposeRuntime,
  evictAgent,
  isTurnRunning,
  prepareRuntime,
  setSessionActiveResolver
} from './runtime/host'
export {
  cancelInteractionsOf,
  resolveInteraction,
  setInteractionAutoResolver
} from './runtime/interaction'
export { resolveUnattendedInteraction } from './runtime/interactionPolicy'
export { abortTurn, discardSessionTurn, onSessionRuntimeDiscard, runTurn } from './loop/turn'
export { listMcpToolsByRuntime, testMcpByRuntime } from './mcp'
export { onSessionStatusChange } from './session/status'
