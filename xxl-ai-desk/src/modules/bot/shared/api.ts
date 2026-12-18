/*
 * Bot 域 preload API 契约。
 * @author xuxueli 2026-12-13
 */

import type {
  BotChangedEvent,
  BotDTO,
  BotInspectionStatusDTO,
  BotMessageDTO,
  BotSaveInput,
  BotSessionCreateResult,
  BotTaskDTO
} from './contracts'

export interface BotApi {
  /* 读取 Bot 定义（不存在时懒创建） */
  get(): Promise<BotDTO>
  /* 保存 Bot 定义 */
  save(input: BotSaveInput): Promise<BotDTO>
  /* 最近消息（按时间正序） */
  messages(limit?: number): Promise<BotMessageDTO[]>
  /* 发送消息：流式事件经 onChanged 推送 */
  send(text: string): Promise<void>
  /* 终止当前回合 */
  abort(): Promise<void>
  /* 删除一条对话消息 */
  removeMessage(id: number): Promise<void>
  /* 清空 Bot 对话（不影响任务与长期记忆） */
  clearMessages(): Promise<void>
  /* 任务列表 */
  listTasks(): Promise<BotTaskDTO[]>
  /* 任务详情 */
  getTask(id: number): Promise<BotTaskDTO | null>
  /* 删除任务：运行中的当前步骤会话会一并终止 */
  deleteTask(id: number): Promise<void>
  /* 巡检运行状态（上次 / 下次巡检时间） */
  inspectionStatus(): Promise<BotInspectionStatusDTO>
  /* 在 Bot 绑定项目下新建会话（沿用绑定的 Agent / 模型 / 权限） */
  createSession(projectId: number): Promise<BotSessionCreateResult>
  /* Bot 定义 / 消息增量 / 任务变化 */
  onChanged(cb: (payload: BotChangedEvent) => void): () => void
}
