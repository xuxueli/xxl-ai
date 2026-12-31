/*
 * 会话摘要生成：调用一次无工具的模型补全，把旧摘要与增量对话压缩成定长摘要。
 *   - 运行在运行时进程（不访问数据库），结果回传主进程落库。
 *
 * @author xuxueli 2026-11-29
 */

import { SESSION_SUMMARY_MAX_CHARS } from '../../shared/session'
import { clipMarkdown } from '@modules/common/shared'
import { translate } from '@modules/common/shared/i18n'
import type { SessionSummaryGenerateInput } from '../../shared/protocol'
import { completeText, textOf } from '../model/invoke'

/* 摘要章节（按当前语言生成，作为固定章节名） */
function dimensions(language: 'zh' | 'en'): string[] {
  return [
    translate(language, 'harness.summaryDim.background'),
    translate(language, 'harness.summaryDim.goal'),
    translate(language, 'harness.summaryDim.decision'),
    translate(language, 'harness.summaryDim.progress'),
    translate(language, 'harness.summaryDim.lesson'),
    translate(language, 'harness.summaryDim.todo')
  ]
}

/* 生成摘要：低温度、固定模板，输出截断到固定上限；每次模型调用统一记录 trace */
export async function generateSessionSummaryContent(
  input: SessionSummaryGenerateInput
): Promise<string> {
  const message = await completeText({
    provider: { ...input.provider, sessionId: input.sessionId },
    modelId: input.modelId,
    language: input.language,
    systemPrompt: translate(input.language, 'harness.summaryGen.system', dimensions(input.language)),
    userContent: translate(input.language, 'harness.summaryGen.user', [
      input.oldSummary.trim() || translate(input.language, 'harness.summaryGen.empty'),
      input.transcript
    ]),
    temperature: 0.2,
    timeoutMs: 120_000
  })
  return clipMarkdown(textOf(message), SESSION_SUMMARY_MAX_CHARS)
}
