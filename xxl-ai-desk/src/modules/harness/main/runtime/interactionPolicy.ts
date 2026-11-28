/*
 * 无人值守会话的交互策略：人机模式关闭时不推送审批 / 询问面板，由主进程直接结算。
 *   - 权限审批：保持任务所选的权限档位，自动拒绝越界写入与命令；
 *   - ask_user：不伪造用户选择，交回模型基于已有信息自行决策；
 *   - 人机模式由调用方按会话实际生效值传入，策略本身不读取数据。
 *
 * @author xuxueli 2026-11-29
 */

import type { InteractionRequest, InteractionResult, SessionHumanMode } from '../../shared'

/*
 * 解析无人值守交互结果：返回 null 表示仍需人工处理。
 * 只在会话人机模式关闭时生效，手动会话行为不变。
 */
export function resolveUnattendedInteraction(
  humanMode: SessionHumanMode,
  request: InteractionRequest
): InteractionResult | null {
  if (humanMode === 'on') {
    return null
  }
  /* 越界写入 / 命令：自动拒绝，模型收到原因后自行收敛到工作区内 */
  if (request.kind === 'permission') {
    return { status: 'denied' }
  }
  /* 方案选择：交回模型自行决策，避免把「无人值守」伪装成用户已选 */
  return { status: 'auto' }
}
