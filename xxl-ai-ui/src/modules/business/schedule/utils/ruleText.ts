/**
 * 定时任务规则文案：7 段表达式转可读描述
 * @author xxl-ai 2026-01-01
 */
import { t } from '@/i18n'
import { expandScheduleField, parseScheduleExpression, type ScheduleFieldKey, type ScheduleRule } from './rule'
import { isZeroValue, scheduleTimeOf } from './ruleShape'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function listText(rule: ScheduleRule, key: ScheduleFieldKey, format: (value: number) => string): string {
  const field = rule[key]
  if (field.mode === 'any') {
    return ''
  }
  return expandScheduleField(field, key).map(format).join(t('business.schedule.rule.separator'))
}

function timeText(rule: ScheduleRule): string {
  const time = scheduleTimeOf(rule)
  if (time) {
    return `${pad(time.hour)}:${pad(time.minute)}:${pad(time.second)}`
  }
  if (rule.hour.mode === 'any' && rule.minute.mode === 'step' && isZeroValue(rule.second)) {
    return t('business.schedule.rule.desc.everyNMinutes', [rule.minute.step])
  }
  if (rule.hour.mode === 'step' && isZeroValue(rule.minute) && isZeroValue(rule.second)) {
    return t('business.schedule.rule.desc.everyNHours', [rule.hour.step])
  }
  if (rule.hour.mode === 'any' && rule.minute.mode === 'any' && rule.second.mode === 'any') {
    return t('business.schedule.rule.desc.everySecond')
  }
  if (rule.hour.mode === 'any' && rule.minute.mode === 'any' && isZeroValue(rule.second)) {
    return t('business.schedule.rule.desc.everyMinute')
  }
  return ''
}

/** 将 7 段表达式转换为可读中文描述，非法表达式返回占位文案 */
export function describeScheduleExpression(expression: string): string {
  const rule = parseScheduleExpression(expression)
  if (!rule) {
    return t('business.schedule.rule.invalid')
  }
  const time = timeText(rule)
  const timePart = time || expression
  const yearText = listText(rule, 'year', (value) => String(value))
  const monthText = listText(rule, 'month', (value) => String(value))
  const dayText = listText(rule, 'day', (value) => (value === 0 ? t('business.schedule.rule.dayLast') : String(value)))
  const weekdayText = listText(rule, 'weekday', (value) => t(`business.schedule.rule.weekday.${value}` as never))
  if (!yearText && !monthText && !dayText && !weekdayText) {
    if (!time) {
      return t('business.schedule.rule.desc.custom', [timePart])
    }
    return /^\d{2}:\d{2}:\d{2}$/.test(time) ? t('business.schedule.rule.desc.dailyAt', [time]) : time
  }
  if (!yearText && !monthText) {
    if (dayText && weekdayText) {
      return t('business.schedule.rule.desc.monthlyAndWeekly', [dayText, weekdayText, timePart])
    }
    if (dayText) {
      return t('business.schedule.rule.desc.monthlyAt', [dayText, timePart])
    }
    return t('business.schedule.rule.desc.weeklyAt', [weekdayText, timePart])
  }
  const parts: string[] = []
  if (yearText) parts.push(t('business.schedule.rule.desc.yearPart', [yearText]))
  if (monthText) parts.push(t('business.schedule.rule.desc.monthPart', [monthText]))
  if (dayText) parts.push(t('business.schedule.rule.desc.dayPart', [dayText]))
  if (weekdayText) parts.push(t('business.schedule.rule.desc.weekdayPart', [weekdayText]))
  return `${parts.join(' ')} ${timePart}`
}
