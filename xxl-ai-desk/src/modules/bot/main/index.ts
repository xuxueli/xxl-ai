/*
 * Bot 主进程公共出口：驱动生命周期与运行时清理。
 * @author xuxueli 2026-12-13
 */

export { disposeBotRuntime } from './runtime'
export {
  disposeBotSupervisor,
  runBotTaskNow,
  startBotSupervisor
} from './supervisor'
export { getBot } from './botService'
export { ensureDefaultBot } from './seed'
