/*
 * Bot 规划 / 验收决策：一次无工具补全，强制 JSON；结果不落 verdict 字段。
 * @author xuxueli 2026-12-13
 */

import { t } from '@modules/common/main/i18n'
import { getSettings } from '@modules/settings/settings/main'
import {
  BOT_MAX_STEPS,
  type BotTaskDTO,
  type BotTaskPlanStep,
  type BotTaskStepProgress
} from '../shared/contracts'
import { runBotGenerate } from './runtime'
import { getBot } from './botService'
import { resolveBotChatTarget } from './modelTarget'
import {
  buildPlanSystemPrompt,
  buildPlanUserPrompt,
  buildReviewSystemPrompt,
  buildReviewUserPrompt
} from './prompt'

/* 从模型输出中提取 JSON */
function parseJsonBlock(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error(t('bot.error.decisionInvalid'))
  }
  return JSON.parse(cleaned.slice(start, end + 1))
}

/* 校验并归一计划 */
function normalizePlanSteps(raw: unknown, botProjectIds: Set<number>): BotTaskPlanStep[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(t('bot.error.decisionInvalid'))
  }
  if (raw.length > BOT_MAX_STEPS) {
    throw new Error(t('bot.error.stepLimit', [BOT_MAX_STEPS]))
  }
  return raw.map((item, index) => {
    const source = item as Record<string, unknown>
    const projectId = Number(source.projectId) || 0
    if (!botProjectIds.has(projectId)) {
      throw new Error(t('bot.error.projectNotBound', [projectId]))
    }
    const title = String(source.title ?? '').trim()
    const goal = String(source.goal ?? '').trim()
    if (!title || !goal) {
      throw new Error(t('bot.error.decisionInvalid'))
    }
    return {
      no: index + 1,
      projectId,
      title,
      goal,
      acceptance: String(source.acceptance ?? '').trim()
    }
  })
}

/* 规划任务 */
export async function planTask(task: BotTaskDTO): Promise<BotTaskPlanStep[]> {
  const bot = getBot()
  const target = resolveBotChatTarget(bot)
  if ('error' in target) {
    throw new Error(target.error)
  }
  const text = await runBotGenerate({
    provider: target.provider,
    modelId: target.modelId,
    reasoningLevel: bot.reasoningLevel,
    systemPrompt: buildPlanSystemPrompt(),
    userContent: buildPlanUserPrompt(task, bot),
    language: getSettings().language,
    temperature: 0.2,
    maxTokens: 2000,
    timeoutMs: 120_000
  })
  const parsed = parseJsonBlock(text) as { steps?: unknown }
  return normalizePlanSteps(
    parsed.steps,
    new Set(bot.projectBindings.map((item) => item.projectId))
  )
}

/* 验收结果 */
export interface ReviewDecision {
  verdict: 'pass' | 'retry' | 'replan' | 'failed'
  reason: string
  progress: string
  newSteps: BotTaskPlanStep[]
}

/* 验收步骤 */
export async function reviewStep(
  task: BotTaskDTO,
  plan: BotTaskPlanStep,
  state: BotTaskStepProgress,
  sessionOutput: string
): Promise<ReviewDecision> {
  const bot = getBot()
  const target = resolveBotChatTarget(bot)
  if ('error' in target) {
    throw new Error(target.error)
  }
  const text = await runBotGenerate({
    provider: target.provider,
    modelId: target.modelId,
    reasoningLevel: bot.reasoningLevel,
    systemPrompt: buildReviewSystemPrompt(),
    userContent: buildReviewUserPrompt(
      task,
      plan,
      sessionOutput,
      state.attempts,
      state.progress
    ),
    language: getSettings().language,
    temperature: 0.2,
    maxTokens: 2000,
    timeoutMs: 120_000
  })
  const parsed = parseJsonBlock(text) as Record<string, unknown>
  const verdict = String(parsed.verdict ?? '')
  if (!['pass', 'retry', 'replan', 'failed'].includes(verdict)) {
    throw new Error(t('bot.error.decisionInvalid'))
  }
  const newSteps =
    verdict === 'replan'
      ? normalizePlanSteps(
          parsed.newSteps,
          new Set(bot.projectBindings.map((item) => item.projectId))
        )
      : []
  return {
    verdict: verdict as ReviewDecision['verdict'],
    reason: String(parsed.reason ?? '').trim(),
    progress: String(parsed.progress ?? '').trim() || String(parsed.reason ?? '').trim(),
    newSteps
  }
}
