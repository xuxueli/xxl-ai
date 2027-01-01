/**
 * 定时任务规则形态识别：单次 / 间隔 / 循环 / Cron
 * @author xxl-ai 2026-01-01
 */
import { singleScheduleValue, type ScheduleField, type ScheduleRule } from './rule'

export interface ScheduleTime {
  hour: number
  minute: number
  second: number
}

export type ScheduleMode = 'once' | 'interval' | 'cycle' | 'cron'

/** 判断字段是否为单值 0（用于识别最后一天等特殊值） */
export function isZeroValue(field: ScheduleField): boolean {
  return singleScheduleValue(field) === 0
}

/** 提取规则的每日固定时分秒，非固定时间返回 null */
export function scheduleTimeOf(rule: ScheduleRule): ScheduleTime | null {
  const hour = singleScheduleValue(rule.hour)
  const minute = singleScheduleValue(rule.minute)
  const second = singleScheduleValue(rule.second)
  return hour !== null && minute !== null && second !== null ? { hour, minute, second } : null
}

function isOnceRule(rule: ScheduleRule): boolean {
  if (!scheduleTimeOf(rule) || rule.weekday.mode !== 'any') {
    return false
  }
  const year = singleScheduleValue(rule.year)
  const month = singleScheduleValue(rule.month)
  const day = singleScheduleValue(rule.day)
  return year !== null && month !== null && day !== null && day !== 0
}

function isCycleRule(rule: ScheduleRule): boolean {
  if (!scheduleTimeOf(rule) || rule.year.mode !== 'any' || rule.month.mode !== 'any') {
    return false
  }
  const weekdayAny = rule.weekday.mode === 'any'
  const dayAny = rule.day.mode === 'any'
  if (weekdayAny && dayAny) {
    return true
  }
  if (!weekdayAny && dayAny) {
    return singleScheduleValue(rule.weekday) !== null
  }
  if (weekdayAny && !dayAny) {
    const day = singleScheduleValue(rule.day)
    return day !== null && day > 0
  }
  return false
}

/** 识别规则形态：单次 / 间隔 / 循环 / Cron */
export function scheduleModeOf(rule: ScheduleRule): ScheduleMode {
  const dateLimited = rule.year.mode !== 'any' || rule.month.mode !== 'any'
  if (!dateLimited && rule.day.mode === 'any' && rule.weekday.mode === 'any') {
    if (rule.hour.mode === 'step' && isZeroValue(rule.minute) && isZeroValue(rule.second)) {
      return 'interval'
    }
    if (rule.hour.mode === 'any' && rule.minute.mode === 'step' && isZeroValue(rule.second)) {
      return 'interval'
    }
  }
  if (isOnceRule(rule)) {
    return 'once'
  }
  return isCycleRule(rule) ? 'cycle' : 'cron'
}

/** 识别间隔规则的时间单位（小时 / 分钟） */
export function scheduleIntervalUnitOf(rule: ScheduleRule): 'minute' | 'hour' {
  return rule.hour.mode === 'step' ? 'hour' : 'minute'
}
