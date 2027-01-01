/*
 * IPC 网关：聚合各领域模块的处理器注册，本文件只做装配。
 *   - 直接引用各模块 main/ipc：注册意图只存在于组合根，避免模块 barrel 因 IPC 装配产生循环依赖；
 *   - 跨域编排所需的其它域能力在此注入。
 * @author xuxueli 2026-11-07
 */

import type { BrowserWindow } from 'electron'
import { createIpcContext } from '@modules/common/main/ipc'
import { registerPlatformIpc } from '@modules/platform/main/ipc'
import { registerComputerIpc } from '@modules/plugin/computer/main/ipc'
import { registerAppCenterIpc } from '@modules/appCenter/appCenter/main/ipc'
import { registerSettingsIpc } from '@modules/settings/settings/main/ipc'
import { registerAgentIpc } from '@modules/plugin/agent/main/ipc'
import { registerProviderIpc } from '@modules/settings/provider/main/ipc'
import { registerProjectIpc } from '@modules/plugin/project/main/ipc'
import { registerMemoryIpc } from '@modules/plugin/memory/main/ipc'
import { registerKnowledgeIpc } from '@modules/plugin/knowledge/main/ipc'
import { registerChatIpc } from '@modules/chat/main/ipc'
import { registerGitIpc } from '@modules/toolPanel/git/main/ipc'
import { registerTerminalIpc } from '@modules/toolPanel/terminal/main/ipc'
import { registerFileIpc } from '@modules/toolPanel/file/main/ipc'
import { registerNoteIpc } from '@modules/appCenter/apps/note/main/ipc'
import { registerBrowserIpc } from '@modules/toolPanel/browser/main/ipc'
import { registerMcpIpc } from '@modules/plugin/mcp/main/ipc'
import { registerSkillIpc } from '@modules/plugin/skill/main/ipc'
import { registerObservationIpc } from '@modules/toolPanel/observation/main/ipc'
import { registerScheduleIpc } from '@modules/schedule/main/ipc'
import { registerBotIpc } from '@modules/appCenter/apps/bot/main/ipc'
import { registerTranslateIpc } from '@modules/appCenter/apps/translate/main/ipc'
import { cleanupEventRequests, countSessionsByAgents } from '@modules/chat/main'
import { configureHarnessRuntime } from './harnessWiring'

/* 注册全部 IPC 处理器 */
export function registerIpc(getWindow: () => BrowserWindow | null): void {
  const ipc = createIpcContext(getWindow)
  /* Harness 依赖先于业务 IPC 装配：会话入口随时可能触发一轮运行 */
  configureHarnessRuntime(ipc, getWindow)
  registerPlatformIpc(ipc)
  registerComputerIpc(ipc)
  registerAppCenterIpc(ipc)
  /* 关闭开发者模式后异步清空历史观测请求体并 VACUUM */
  registerSettingsIpc(ipc, { onDeveloperModeDisabled: cleanupEventRequests })
  /* Agent 删除保护与会话占用统计由会话域提供，避免 agent 反向依赖 chat */
  registerAgentIpc(ipc, { countSessionsByAgents })
  registerProviderIpc(ipc)
  registerProjectIpc(ipc)
  registerMemoryIpc(ipc)
  registerKnowledgeIpc(ipc)
  registerChatIpc(ipc)
  registerGitIpc(ipc)
  registerTerminalIpc(ipc)
  registerFileIpc(ipc)
  registerNoteIpc(ipc)
  registerBrowserIpc(ipc)
  registerMcpIpc(ipc)
  registerSkillIpc(ipc)
  registerObservationIpc(ipc)
  registerScheduleIpc(ipc)
  registerBotIpc(ipc)
  registerTranslateIpc(ipc)
}
