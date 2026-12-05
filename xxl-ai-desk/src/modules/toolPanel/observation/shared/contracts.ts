/*
 * 会话观测契约：会话摘要只读信息。
 *   - 会话消息 / 模型通讯由渲染层直接读取会话详情；
 *   - 观测域只保留摘要查询。
 * @author xuxueli 2026-12-05
 */

/* 会话摘要信息：正文与游标，供会话观测面板只读展示 */
export interface SessionSummaryDTO {
  /* 摘要正文（未生成时为空） */
  content: string
  /* 摘要覆盖到的最后一条消息 ID（0 表示未生成） */
  lastMessageId: number
  /* 摘要生成时间（ISO，未生成为空） */
  updateTime: string
  /* 摘要游标之后的真实用户轮次 */
  turnsAfter: number
}
