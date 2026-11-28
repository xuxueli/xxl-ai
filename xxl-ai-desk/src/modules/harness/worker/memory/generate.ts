/*
 * Agent 记忆生成：调用一次无工具的模型补全，把旧记忆与最近对话压缩成固定四段。
 *   - 运行在运行时进程（不访问数据库），结果回传主进程落库。
 *
 * @author xuxueli 2026-11-29
 */

import { AGENT_MEMORY_MAX_CHARS } from '@modules/plugin/agent/shared'
import { translate } from '@modules/common/shared/i18n'
import type { MemoryGenerateInput } from '../../shared/protocol'
import { completeText, textOf } from '../model/invoke'

/* 维度标题（按当前语言生成，作为固定章节名） */
function dimensions(language: 'zh' | 'en'): string[] {
  return [
    translate(language, 'harness.memoryDim.preference'),
    translate(language, 'harness.memoryDim.fact'),
    translate(language, 'harness.memoryDim.decision'),
    translate(language, 'harness.memoryDim.todo')
  ]
}

/* 生成记忆：低温度、固定模板，输出截断到固定上限；每次模型调用统一记录 trace */
export async function generateMemoryContent(input: MemoryGenerateInput): Promise<string> {
  const message = await completeText({
    provider: { ...input.provider, sessionId: input.sessionId },
    modelId: input.modelId,
    language: input.language,
    systemPrompt: translate(input.language, 'harness.memoryGen.system', dimensions(input.language)),
    userContent: translate(input.language, 'harness.memoryGen.user', [
      input.oldMemory.trim() || translate(input.language, 'harness.memoryGen.empty'),
      input.transcript
    ]),
    temperature: 0.2,
    maxTokens: 3000,
    timeoutMs: 120_000,
    trace: {
      sessionId: input.sessionId,
      source: 'memory'
    }
  })
  return textOf(message).slice(0, AGENT_MEMORY_MAX_CHARS)
}
