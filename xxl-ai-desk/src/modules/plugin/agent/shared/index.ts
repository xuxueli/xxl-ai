/*
 * agent 模块跨进程公共契约出口。
 * @author xuxueli 2026-11-07
 */

export type { AgentApi } from './api'
export { AGENT_AVATAR_PRESETS, resolveAgentAvatar } from './agentPresets'
export type { AgentAvatarPreset } from './agentPresets'
export {
  AGENT_DESCRIPTION_MAX_CHARS,
  AGENT_INSTRUCTION_MAX_CHARS,
  AGENT_NAME_MAX_CHARS,
  AGENT_TOOL_KEYS,
  DEFAULT_AGENT_AVATAR,
  DEFAULT_AGENT_TOOLS,
  DEFAULT_AGENT_TOOLS_JSON,
  serializeAgentTools,
  EMPTY_AGENT_TOOLS
} from './contracts'
export type {
  AgentDTO,
  AgentSaveInput,
  AgentToolKey,
  AgentToolSwitches
} from './contracts'
