/*
 * 无人值守会话的交互策略：人机协同为自主决策时不推送审批 / 询问面板，由主进程直接结算。
 *   - 权限审批：保持任务所选的资源权限档位，自动拒绝越界写入与命令；
 *   - ask_user：不伪造用户选择，交回模型基于已有信息自行决策；
 *   - 人机协同由调用方按会话实际生效值传入，策略本身不读取数据。
 *
 * @author xuxueli 2026-11-29
 */

import type { InteractionRequest, InteractionResult, SessionCollaborationMode } from '../../shared'

/*
 * 解析无人值守交互结果：返回 null 表示仍需人工处理。
 * 只在会话人机协同为自主决策时生效，手动会话行为不变。
 */
export function resolveUnattendedInteraction(
  collaborationMode: SessionCollaborationMode,
  request: InteractionRequest
): InteractionResult | null {
  if (collaborationMode === 'ask-user') {
    return null
  }
  /* 越界写入 / 命令：自动拒绝，模型收到原因后自行收敛到工作区内 */
  if (request.kind === 'permission') {
    return { status: 'declined' }
  }
  /* 方案选择：交回模型自行决策，避免把「无人值守」伪装成用户已选 */
  return { status: 'autonomous' }
}
