/*
 * Bot 原生工具定义：工具名、双语描述与 JSON Schema，供 Worker 装配给模型。
 * @author xuxueli 2026-12-19
 */

/* Bot 工具名：主进程按名称分发，Worker 按定义声明 */
export const BOT_TOOL = {
  createTask: 'create_task',
  taskCommand: 'task_command',
  sessionRead: 'session_read'
} as const

export type BotToolName = (typeof BOT_TOOL)[keyof typeof BOT_TOOL]

/* 工具定义：parameters 为纯 JSON Schema，不依赖第三方 SDK 类型 */
export interface BotToolDefinition {
  name: BotToolName
  description: string
  parameters: Record<string, unknown>
}

/* 工具清单：与主进程 turn.ts 的动作分发一一对应 */
export const BOT_TOOL_DEFINITIONS: BotToolDefinition[] = [
  {
    name: BOT_TOOL.createTask,
    description:
      '创建任务并委派给绑定项目的 Agent 执行，每个步骤绑定一个项目，可复用同项目已有会话。\nCreate a task and delegate it to bound project agents; each step binds one bound project and may reuse an existing session.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '任务标题 / Task title' },
        goal: { type: 'string', description: '任务目标 / Task goal' },
        acceptance: { type: 'string', description: '验收标准 / Acceptance criteria' },
        timeoutMinutes: {
          type: 'integer',
          description: '任务超时时间（分钟），0 表示不限制 / Timeout minutes, 0 means unlimited'
        },
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          description: '按顺序执行的任务步骤 / Ordered task steps',
          items: {
            type: 'object',
            properties: {
              projectId: {
                type: 'integer',
                description: '已绑定项目的 projectId / Bound project id'
              },
              title: { type: 'string', description: '步骤标题 / Step title' },
              goal: { type: 'string', description: '步骤目标 / Step goal' },
              acceptance: { type: 'string', description: '步骤验收标准 / Step acceptance' },
              sessionId: {
                type: 'integer',
                description:
                  '可选：复用同项目已有会话的 sessionId，不传则新建会话 / Optional existing session id in the same project to reuse; omit to create a new session'
              }
            },
            required: ['projectId', 'title', 'goal']
          }
        }
      },
      required: ['title', 'goal', 'steps']
    }
  },
  {
    name: BOT_TOOL.taskCommand,
    description: '终止或重试指定任务。\nCancel or retry a task by taskId.',
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'integer', description: '任务 ID / Task id' },
        command: {
          type: 'string',
          enum: ['cancel', 'retry'],
          description: '任务命令 / Task command'
        }
      },
      required: ['taskId', 'command']
    }
  },
  {
    name: BOT_TOOL.sessionRead,
    description:
      '按会话 ID 读取已绑定项目会话的最近正文。\nRead the recent transcript of a bound project session by sessionId.',
    parameters: {
      type: 'object',
      properties: {
        sessionId: { type: 'integer', description: '会话 ID / Session id' }
      },
      required: ['sessionId']
    }
  }
]
