/*
 * 定时任务规则形态识别：固定时刻、触发模式与间隔单位。
 *   - 编辑器（视图切换）与规则文案（可读描述）共用同一份判定，避免口径漂移；
 *   - 只做规则读取，不修改规则。
 * @author xuxueli 2026-11-15
 */

import { singleScheduleValue, type ScheduleField, type ScheduleRule } from '@modules/schedule/shared'

/* 固定时刻（时 / 分 / 秒均为单值） */
export interface ScheduleTime {
  hour: number
  minute: number
  second: number
}

/* 触发模式：单次 / 间隔 / 循环 / Cron */
export type ScheduleMode = 'once' | 'interval' | 'cycle' | 'cron'

/* 字段位是否仅取 0（识别「每 N 分钟 / 小时」中的归零位） */
export function isZeroValue(field: ScheduleField): boolean {
  return singleScheduleValue(field) === 0
}

/* 固定时刻：时分秒均为单值时返回，否则返回 null */
export function scheduleTimeOf(rule: ScheduleRule): ScheduleTime | null {
  const hour = singleScheduleValue(rule.hour)
  const minute = singleScheduleValue(rule.minute)
  const second = singleScheduleValue(rule.second)
  return hour !== null && minute !== null && second !== null
    ? { hour, minute, second }
    : null
}

/* 单次规则：年月日均为单值且不按星期重复，时刻为固定时刻 */
function isOnceRule(rule: ScheduleRule): boolean {
  if (!scheduleTimeOf(rule) || rule.weekday.mode !== 'any') {
    return false
  }
  const year = singleScheduleValue(rule.year)
  const month = singleScheduleValue(rule.month)
  const day = singleScheduleValue(rule.day)
  return year !== null && month !== null && day !== null && day !== 0
}

/* 循环规则：不限定年月且时刻固定，支持每天 / 每周X / 每月X号 */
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

/* 按规则形态识别触发模式 */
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

/* 间隔单位：小时步长按小时，其余按分钟 */
export function scheduleIntervalUnitOf(rule: ScheduleRule): 'minute' | 'hour' {
  return rule.hour.mode === 'step' ? 'hour' : 'minute'
}
