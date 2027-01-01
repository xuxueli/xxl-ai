/**
 * 定时任务触发规则：7 段表达式（秒 分 时 日 月 周 年）解析、格式化与下次触发计算
 * @author xxl-ai 2026-01-01
 */

export type ScheduleFieldKey = 'year' | 'month' | 'day' | 'weekday' | 'hour' | 'minute' | 'second'
export type ScheduleFieldMode = 'any' | 'values' | 'range' | 'step'

export interface ScheduleField {
  mode: ScheduleFieldMode
  values: number[]
  from: number
  to: number
  step: number
}

export type ScheduleRule = Record<ScheduleFieldKey, ScheduleField>

export const SCHEDULE_FIELD_META: Record<ScheduleFieldKey, { min: number; max: number; allowLastDay: boolean }> = {
  year: { min: 1970, max: 2099, allowLastDay: false },
  month: { min: 1, max: 12, allowLastDay: false },
  day: { min: 1, max: 31, allowLastDay: true },
  weekday: { min: 1, max: 7, allowLastDay: false },
  hour: { min: 0, max: 23, allowLastDay: false },
  minute: { min: 0, max: 59, allowLastDay: false },
  second: { min: 0, max: 59, allowLastDay: false }
}

const EXPRESSION_ORDER: ScheduleFieldKey[] = ['second', 'minute', 'hour', 'day', 'month', 'weekday', 'year']

export const SCHEDULE_DEFAULT_EXPRESSION = '0 0 9 * * * *'
export const SCHEDULE_MIN_GAP_SECONDS = 60

/** 按字段与模式创建默认字段规则 */
export function createScheduleField(key: ScheduleFieldKey, mode: ScheduleFieldMode): ScheduleField {
  const { min, max } = SCHEDULE_FIELD_META[key]
  const isYear = key === 'year'
  const currentYear = new Date().getFullYear()
  if (mode === 'values') {
    return { mode, values: [isYear ? currentYear : min], from: min, to: max, step: 1 }
  }
  if (mode === 'range') {
    const from = isYear ? currentYear : min
    return { mode, values: [], from, to: isYear ? from + 1 : max, step: 1 }
  }
  if (mode === 'step') {
    return { mode, values: [], from: isYear ? currentYear : min, to: max, step: 1 }
  }
  return { mode, values: [], from: min, to: max, step: 1 }
}

function parseNumber(text: string, min: number, max: number): number {
  if (!/^\d+$/.test(text)) {
    throw new Error('invalid number')
  }
  const value = Number(text)
  if (value < min || value > max) {
    throw new Error('out of range')
  }
  return value
}

function parseField(text: string, key: ScheduleFieldKey): ScheduleField {
  const { min, max, allowLastDay } = SCHEDULE_FIELD_META[key]
  const token = text.trim()
  if (!token) {
    throw new Error('empty field')
  }
  if (token === '*') {
    return { mode: 'any', values: [], from: min, to: max, step: 1 }
  }
  const values: number[] = []
  let range: { from: number; to: number } | null = null
  let step: { from: number; step: number } | null = null
  for (const part of token.split(',')) {
    if (allowLastDay && part === 'L') {
      values.push(0)
      continue
    }
    if (part === '*') {
      return { mode: 'any', values: [], from: min, to: max, step: 1 }
    }
    const slash = part.indexOf('/')
    if (slash >= 0) {
      const base = part.slice(0, slash)
      const stepValue = Number(part.slice(slash + 1))
      if (!Number.isInteger(stepValue) || stepValue < 1) {
        throw new Error('invalid step')
      }
      if (step) {
        throw new Error('duplicate step')
      }
      if (base === '*') {
        step = { from: min, step: stepValue }
        continue
      }
      const dash = base.indexOf('-')
      if (dash > 0) {
        const from = parseNumber(base.slice(0, dash), min, max)
        const to = parseNumber(base.slice(dash + 1), min, max)
        if (from > to) {
          throw new Error('invalid range')
        }
        for (let v = from; v <= to; v += stepValue) {
          values.push(v)
        }
        continue
      }
      step = { from: parseNumber(base, min, max), step: stepValue }
      continue
    }
    const dash = part.indexOf('-')
    if (dash > 0) {
      if (range) {
        throw new Error('duplicate range')
      }
      const from = parseNumber(part.slice(0, dash), min, max)
      const to = parseNumber(part.slice(dash + 1), min, max)
      if (from > to) {
        throw new Error('invalid range')
      }
      range = { from, to }
      continue
    }
    values.push(parseNumber(part, min, max))
  }
  if (step) {
    if (values.length > 0 || range) {
      throw new Error('mixed field')
    }
    return { mode: 'step', values: [], from: step.from, to: max, step: step.step }
  }
  if (range) {
    if (values.length > 0) {
      const merged = new Set(values)
      for (let v = range.from; v <= range.to; v += 1) {
        merged.add(v)
      }
      return { mode: 'values', values: [...merged].sort((a, b) => a - b), from: min, to: max, step: 1 }
    }
    return { mode: 'range', values: [], from: range.from, to: range.to, step: 1 }
  }
  if (values.length === 0) {
    throw new Error('empty field')
  }
  return { mode: 'values', values: [...new Set(values)].sort((a, b) => a - b), from: min, to: max, step: 1 }
}

function formatField(field: ScheduleField, key: ScheduleFieldKey): string {
  const { min, allowLastDay } = SCHEDULE_FIELD_META[key]
  if (field.mode === 'any') {
    return '*'
  }
  if (field.mode === 'range') {
    return `${field.from}-${field.to}`
  }
  if (field.mode === 'step') {
    return `${field.from === min ? '*' : field.from}/${field.step}`
  }
  const tokens = field.values
    .filter((v) => !(allowLastDay && v === 0))
    .sort((a, b) => a - b)
    .map(String)
  if (allowLastDay && field.values.includes(0)) {
    tokens.push('L')
  }
  return tokens.length > 0 ? tokens.join(',') : '*'
}

/** 解析 7 段表达式为规则对象，非法返回 null */
export function parseScheduleExpression(expression: string): ScheduleRule | null {
  const parts = (expression || '').trim().split(/\s+/)
  if (parts.length !== EXPRESSION_ORDER.length) {
    return null
  }
  try {
    const rule = {} as ScheduleRule
    EXPRESSION_ORDER.forEach((key, index) => {
      rule[key] = parseField(parts[index], key)
    })
    return rule
  } catch {
    return null
  }
}

/** 规则对象格式化为 7 段表达式 */
export function formatScheduleExpression(rule: ScheduleRule): string {
  return EXPRESSION_ORDER.map((key) => formatField(rule[key], key)).join(' ')
}

/** 规范化表达式：解析后重新格式化，非法返回空字符串 */
export function normalizeScheduleExpression(expression: string): string {
  const rule = parseScheduleExpression(expression)
  return rule ? formatScheduleExpression(rule) : ''
}

/** 判断表达式是否合法 */
export function isValidScheduleExpression(expression: string): boolean {
  return parseScheduleExpression(expression) !== null
}

/** 展开字段全部允许取值 */
export function expandScheduleField(field: ScheduleField, key: ScheduleFieldKey): number[] {
  const { min, max } = SCHEDULE_FIELD_META[key]
  if (field.mode === 'values') {
    return [...field.values].sort((a, b) => a - b)
  }
  const from = field.mode === 'any' ? min : field.from
  const to = field.mode === 'range' ? field.to : max
  const step = field.mode === 'step' ? field.step : 1
  const values: number[] = []
  for (let v = from; v <= to; v += step) {
    values.push(v)
  }
  return values
}

/** 取字段唯一枚举值，非单值返回 null */
export function singleScheduleValue(field: ScheduleField): number | null {
  return field.mode === 'values' && field.values.length === 1 ? field.values[0] : null
}

function matchField(field: ScheduleField, key: ScheduleFieldKey, value: number): boolean {
  if (field.mode === 'any') {
    return true
  }
  if (field.mode === 'values') {
    return field.values.includes(value)
  }
  if (field.mode === 'range') {
    return value >= field.from && value <= field.to
  }
  if (field.mode === 'step') {
    return value >= field.from && (value - field.from) % field.step === 0
  }
  return true
}

function matchDay(rule: ScheduleRule, date: Date): boolean {
  const dayField = rule.day
  let dayOk = true
  if (dayField.mode !== 'any') {
    const day = date.getDate()
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
    dayOk = (dayField.values.includes(0) && day === lastDay) || matchField(dayField, 'day', day)
  }
  let weekOk = true
  if (rule.weekday.mode !== 'any') {
    const jsDay = date.getDay() // 0=Sun
    const iso = jsDay === 0 ? 7 : jsDay
    weekOk = matchField(rule.weekday, 'weekday', iso)
  }
  return dayOk && weekOk
}

function nextAllowed(field: ScheduleField, key: ScheduleFieldKey, current: number): number | null {
  for (const v of expandScheduleField(field, key)) {
    if (v > current) {
      return v
    }
  }
  return null
}

function nextRunTimestamp(expression: string, from: number): number | null {
  const rule = parseScheduleExpression(expression)
  if (!rule) {
    return null
  }
  const d = new Date(from + 1000)
  d.setMilliseconds(0)
  for (let i = 0; i < 200000; i += 1) {
    const year = d.getFullYear()
    if (rule.year.mode !== 'any' && !matchField(rule.year, 'year', year)) {
      const next = nextAllowed(rule.year, 'year', year)
      if (next === null) {
        return null
      }
      d.setFullYear(next, 0, 1)
      d.setHours(0, 0, 0, 0)
      continue
    }
    const month = d.getMonth() + 1
    if (rule.month.mode !== 'any' && !matchField(rule.month, 'month', month)) {
      const next = nextAllowed(rule.month, 'month', month)
      if (next === null) {
        d.setFullYear(year + 1, 0, 1)
      } else {
        d.setFullYear(year, next - 1, 1)
      }
      d.setHours(0, 0, 0, 0)
      continue
    }
    if (!matchDay(rule, d)) {
      d.setDate(d.getDate() + 1)
      d.setHours(0, 0, 0, 0)
      continue
    }
    const hour = d.getHours()
    if (rule.hour.mode !== 'any' && !matchField(rule.hour, 'hour', hour)) {
      const next = nextAllowed(rule.hour, 'hour', hour)
      if (next === null) {
        d.setDate(d.getDate() + 1)
        d.setHours(0, 0, 0, 0)
      } else {
        d.setHours(next, 0, 0, 0)
      }
      continue
    }
    const minute = d.getMinutes()
    if (rule.minute.mode !== 'any' && !matchField(rule.minute, 'minute', minute)) {
      const next = nextAllowed(rule.minute, 'minute', minute)
      if (next === null) {
        d.setHours(hour + 1, 0, 0, 0)
      } else {
        d.setMinutes(next, 0, 0)
      }
      continue
    }
    const second = d.getSeconds()
    if (rule.second.mode !== 'any' && !matchField(rule.second, 'second', second)) {
      const next = nextAllowed(rule.second, 'second', second)
      if (next === null) {
        d.setMinutes(minute + 1, 0, 0)
      } else {
        d.setSeconds(next, 0)
      }
      continue
    }
    return d.getTime()
  }
  return null
}

/** 计算未来多次触发时间（本地时区） */
export function nextRunTimes(expression: string, count = 1, from = Date.now()): string[] {
  if (!parseScheduleExpression(expression)) {
    return []
  }
  const total = Math.min(50, Math.max(1, Math.floor(count)))
  const result: string[] = []
  let cursor = from
  for (let i = 0; i < total; i += 1) {
    const next = nextRunTimestamp(expression, cursor)
    if (next === null) {
      break
    }
    result.push(new Date(next).toISOString())
    cursor = next
  }
  return result
}

/** 计算相邻触发的最小间隔（秒） */
export function minimumScheduleGapSeconds(expression: string, count = 20): number {
  const runs = nextRunTimes(expression, count).map((item) => Date.parse(item))
  if (runs.length < 2) {
    return Number.POSITIVE_INFINITY
  }
  let min = Number.POSITIVE_INFINITY
  for (let i = 1; i < runs.length; i += 1) {
    min = Math.min(min, (runs[i] - runs[i - 1]) / 1000)
  }
  return min
}
