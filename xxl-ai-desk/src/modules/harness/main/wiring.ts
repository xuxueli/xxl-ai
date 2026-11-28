/*
 * Harness 依赖装配：组合根在启动时注入数据端口与事件出口。
 *   - 未注入即调用属于启动顺序错误，直接抛出明确错误，避免静默降级；
 *   - Harness 内部只经 harnessDeps() 取依赖，不 import 业务模块实现。
 *
 * @author xuxueli 2026-11-29
 */

import type { HarnessDeps } from '../shared/ports'

let deps: HarnessDeps | null = null

/* 注册 Harness 依赖（组合根调用一次） */
export function configureHarness(next: HarnessDeps): void {
  deps = next
}

/* 取 Harness 依赖：未注册时立即失败，暴露启动装配问题 */
export function harnessDeps(): HarnessDeps {
  if (!deps) {
    throw new Error('Harness dependencies are not configured')
  }
  return deps
}
