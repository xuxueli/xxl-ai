/**
 * echarts - ECharts 动态配置解析与主题工具
 *
 * 负责 Markdown 图表代码块的配置清理、基础校验、主题注册与布局冲突修正，
 * 让模型输出的 ECharts option 在对话区亮/暗主题下都能稳定渲染。
 *
 * @author codingboy 2026-12-24
 */
import * as echarts from 'echarts'
import type { EChartsCoreOption } from 'echarts'
import DOMPurify from 'dompurify'
import { t } from '@/i18n'

/* 亮色图表主题标识 */
const LIGHT_THEME = 'xxl-ai-light'
/* 暗色图表主题标识 */
const DARK_THEME = 'xxl-ai-dark'
/* 数据色板：沿用 ECharts 5 默认配色，避免 ECharts 6 升级后视觉漂移 */
const COLOR_PALETTE = ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4', '#ea7ccc']
/* 亮色主题语义色：与对话区 --chat-* 令牌保持一致 */
const LIGHT_COLORS = {
  text: '#1f2328',
  textSecondary: '#5c6672',
  axisLine: '#d3d9e0',
  splitLine: '#eef1f4',
  splitArea: ['rgba(250, 250, 250, 0.2)', 'rgba(210, 219, 238, 0.2)'],
  tooltipBg: '#ffffff',
  tooltipBorder: '#d3d9e0',
  inactive: '#b8c0c8',
  gridBorder: '#d3d9e0'
}
/* 暗色主题语义色：与公开对话页 .theme-dark 令牌保持一致 */
const DARK_COLORS = {
  text: '#e6edf3',
  textSecondary: '#b3bcc8',
  axisLine: '#30363d',
  splitLine: '#262c35',
  splitArea: ['rgba(255, 255, 255, 0.02)', 'rgba(255, 255, 255, 0.05)'],
  tooltipBg: '#171a21',
  tooltipBorder: '#30363d',
  inactive: '#4b5563',
  gridBorder: '#30363d'
}

/* 主题是否已注册：避免重复 registerTheme */
let themesRegistered = false

/* 坐标轴公共样式 */
function buildAxis(colors: typeof LIGHT_COLORS) {
  return {
    axisLine: { lineStyle: { color: colors.axisLine } },
    axisTick: { lineStyle: { color: colors.axisLine } },
    axisLabel: { color: colors.textSecondary },
    splitLine: { lineStyle: { color: colors.splitLine } },
    splitArea: { areaStyle: { color: colors.splitArea } },
    minorSplitLine: { lineStyle: { color: colors.splitLine } }
  }
}

/* 构建亮/暗主题配置：标题默认左上、图例默认顶部居中，文本与提示框随主题切换 */
function buildTheme(dark: boolean) {
  const colors = dark ? DARK_COLORS : LIGHT_COLORS
  const axis = buildAxis(colors)
  return {
    ...(dark ? { darkMode: true } : {}),
    color: COLOR_PALETTE,
    backgroundColor: 'transparent',
    textStyle: { color: colors.text },
    title: {
      left: 0,
      top: 0,
      textStyle: { color: colors.text },
      subtextStyle: { color: colors.textSecondary }
    },
    legend: {
      top: 0,
      left: 'center',
      bottom: 'auto',
      right: 'auto',
      itemGap: 10,
      textStyle: { color: colors.textSecondary },
      inactiveColor: colors.inactive,
      pageTextStyle: { color: colors.textSecondary }
    },
    tooltip: {
      backgroundColor: colors.tooltipBg,
      borderColor: colors.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: colors.text }
    },
    grid: {
      left: 12,
      right: 16,
      top: 48,
      bottom: 28,
      containLabel: true,
      borderColor: colors.gridBorder
    },
    categoryAxis: axis,
    valueAxis: axis,
    logAxis: axis,
    timeAxis: axis
  }
}

/**
 * 注册图表主题：仅执行一次
 */
export function registerEChartsThemes(): void {
  if (themesRegistered) {
    return
  }
  echarts.registerTheme(LIGHT_THEME, buildTheme(false))
  echarts.registerTheme(DARK_THEME, buildTheme(true))
  themesRegistered = true
}

/**
 * 获取当前亮暗模式对应的 ECharts 主题名
 * @param dark 是否暗色主题
 */
export function getEChartsTheme(dark: boolean): string {
  registerEChartsThemes()
  return dark ? DARK_THEME : LIGHT_THEME
}

/* 判断容器当前是否处于暗色主题：公开对话页看 .theme-dark，管理端看 html.dark */
export function isDarkChartContainer(element: HTMLElement): boolean {
  return Boolean(element.closest('.theme-dark')) || document.documentElement.classList.contains('dark')
}

/* 移除字符串外的 JS 注释（AI 生成的配置偶尔带 // 或 /* *\/ 注释） */
function stripComments(code: string): string {
  let result = ''
  let quote = ''
  let escaped = false
  for (let index = 0; index < code.length; index++) {
    const char = code[index]
    const next = code[index + 1]
    if (escaped) {
      result += char
      escaped = false
      continue
    }
    if (char === '\\') {
      result += char
      escaped = true
      continue
    }
    if (quote) {
      result += char
      if (char === quote) {
        quote = ''
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      result += char
      continue
    }
    /* 单行注释：保留换行，避免相邻 token 粘连 */
    if (char === '/' && next === '/') {
      while (index < code.length && code[index] !== '\n') {
        index++
      }
      if (index < code.length) {
        result += '\n'
      }
      continue
    }
    /* 多行注释：直接跳过 */
    if (char === '/' && next === '*') {
      index += 2
      while (index < code.length && !(code[index] === '*' && code[index + 1] === '/')) {
        index++
      }
      index++
      continue
    }
    result += char
  }
  return result
}

/* 移除字符串外的尾随逗号（JSON.parse 不接受 } / ] 前的逗号） */
function removeTrailingCommas(code: string): string {
  let result = ''
  let quote = ''
  let escaped = false
  for (let index = 0; index < code.length; index++) {
    const char = code[index]
    if (escaped) {
      result += char
      escaped = false
      continue
    }
    if (char === '\\') {
      result += char
      escaped = true
      continue
    }
    if (quote) {
      result += char
      if (char === quote) {
        quote = ''
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      result += char
      continue
    }
    if (char === ',') {
      let nextIndex = index + 1
      while (nextIndex < code.length && /\s/.test(code[nextIndex])) {
        nextIndex++
      }
      if (code[nextIndex] === '}' || code[nextIndex] === ']') {
        continue
      }
    }
    result += char
  }
  return result
}

/* 清理配置源码：去掉变量声明、注释、尾随逗号与末尾分号，兼容常见 AI 输出格式 */
function cleanEChartsSource(source: string): string {
  let text = source.trim()
  text = text.replace(/^`{1,3}|`{1,3}$/g, '').trim()
  text = text.replace(/^(?:const|let|var)\s+[\w$]+\s*=\s*/, '')
  text = text.replace(/^[\w$]+\s*=\s*/, '')
  text = removeTrailingCommas(stripComments(text))
  return text.replace(/;\s*$/, '').trim()
}

/* 上一个非空白字符：用于判断标识符是否处于对象键名位置 */
function previousNonSpace(text: string): string {
  for (let index = text.length - 1; index >= 0; index--) {
    if (!/\s/.test(text[index])) {
      return text[index]
    }
  }
  return ''
}

/* 读取双引号字符串：原样保留，直到闭合引号 */
function readDoubleQuoted(text: string, start: number): { value: string; next: number } {
  let index = start + 1
  while (index < text.length) {
    const char = text[index]
    if (char === '\\') {
      index += 2
      continue
    }
    index++
    if (char === '"') {
      break
    }
  }
  return { value: text.slice(start, index), next: index }
}

/* 读取单引号字符串并转成 JSON 双引号字符串 */
function readSingleQuoted(text: string, start: number): { value: string; next: number } {
  let value = ''
  let index = start + 1
  while (index < text.length) {
    const char = text[index]
    if (char === '\\') {
      const next = text[index + 1]
      if (next === "'") {
        value += "'"
      } else if (next === '"') {
        value += '\\"'
      } else if (next === undefined) {
        break
      } else {
        value += `\\${next}`
      }
      index += 2
      continue
    }
    if (char === "'") {
      index++
      break
    }
    if (char === '"') {
      value += '\\"'
    } else if (char === '\n') {
      value += '\\n'
    } else if (char === '\r') {
      value += '\\r'
    } else if (char === '\t') {
      value += '\\t'
    } else {
      value += char
    }
    index++
  }
  return { value: `"${value}"`, next: index }
}

/* 函数值占位标记：模型常在 formatter 中输出 JS 函数，解析时替换为标记，解析后移除该属性 */
const UNSUPPORTED_FUNCTION = '@@xxl-ai-unsupported-function@@'

/* 跳过字符串字面量：从引号处开始，返回到闭合引号之后的下标 */
function skipQuotedLiteral(text: string, start: number): number {
  const quote = text[start]
  let index = start + 1
  while (index < text.length) {
    const char = text[index]
    if (char === '\\') {
      index += 2
      continue
    }
    index++
    if (char === quote) {
      break
    }
  }
  return index
}

/* 查找配对括号下标（忽略字符串内括号）；未找到返回 -1 */
function findMatchingBracket(text: string, openIndex: number): number {
  const open = text[openIndex]
  const close = open === '(' ? ')' : open === '[' ? ']' : '}'
  let depth = 0
  let index = openIndex
  while (index < text.length) {
    const char = text[index]
    if (char === '"' || char === "'" || char === '`') {
      index = skipQuotedLiteral(text, index)
      continue
    }
    if (char === open) {
      depth++
    } else if (char === close) {
      depth--
      if (depth === 0) {
        return index
      }
    }
    index++
  }
  return -1
}

/* 跳过 function 函数表达式：返回函数结束后的下标，非函数表达式返回 null */
function skipFunctionExpression(text: string, start: number): number | null {
  const keyword = /^function\b/.exec(text.slice(start))
  if (!keyword) {
    return null
  }
  let cursor = start + keyword[0].length
  while (cursor < text.length && /\s/.test(text[cursor])) {
    cursor++
  }
  const nameMatch = /^[A-Za-z_$][\w$]*/.exec(text.slice(cursor))
  if (nameMatch) {
    cursor += nameMatch[0].length
    while (cursor < text.length && /\s/.test(text[cursor])) {
      cursor++
    }
  }
  if (text[cursor] !== '(') {
    return null
  }
  const paramsEnd = findMatchingBracket(text, cursor)
  if (paramsEnd < 0) {
    return null
  }
  cursor = paramsEnd + 1
  while (cursor < text.length && /\s/.test(text[cursor])) {
    cursor++
  }
  if (text[cursor] !== '{') {
    return null
  }
  const bodyEnd = findMatchingBracket(text, cursor)
  return bodyEnd < 0 ? null : bodyEnd + 1
}

/* 跳过箭头函数表达式体：块体按括号配对跳过，表达式体扫描到顶层分隔符 */
function skipArrowBody(text: string, start: number): number {
  let cursor = start
  while (cursor < text.length && /\s/.test(text[cursor])) {
    cursor++
  }
  if (text[cursor] === '{') {
    const bodyEnd = findMatchingBracket(text, cursor)
    return bodyEnd < 0 ? text.length : bodyEnd + 1
  }
  let parenDepth = 0
  let braceDepth = 0
  let bracketDepth = 0
  while (cursor < text.length) {
    const char = text[cursor]
    if (char === '"' || char === "'" || char === '`') {
      cursor = skipQuotedLiteral(text, cursor)
      continue
    }
    if (char === '(') {
      parenDepth++
    } else if (char === ')') {
      if (parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        break
      }
      parenDepth = Math.max(0, parenDepth - 1)
    } else if (char === '{') {
      braceDepth++
    } else if (char === '}') {
      if (parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        break
      }
      braceDepth = Math.max(0, braceDepth - 1)
    } else if (char === '[') {
      bracketDepth++
    } else if (char === ']') {
      if (parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        break
      }
      bracketDepth = Math.max(0, bracketDepth - 1)
    } else if (char === ',' && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
      break
    }
    cursor++
  }
  return cursor
}

/* 跳过箭头函数（含 async 写法）：返回函数结束后的下标，非箭头函数返回 null */
function skipArrowFunction(text: string, start: number): number | null {
  let cursor = start
  const asyncMatch = /^async\b/.exec(text.slice(cursor))
  if (asyncMatch) {
    let next = cursor + asyncMatch[0].length
    while (next < text.length && /\s/.test(text[next])) {
      next++
    }
    const functionEnd = skipFunctionExpression(text, next)
    if (functionEnd !== null) {
      return functionEnd
    }
    cursor = next
  }
  if (text[cursor] === '(') {
    const paramsEnd = findMatchingBracket(text, cursor)
    if (paramsEnd < 0) {
      return null
    }
    let arrow = paramsEnd + 1
    while (arrow < text.length && /\s/.test(text[arrow])) {
      arrow++
    }
    if (text[arrow] !== '=' || text[arrow + 1] !== '>') {
      return null
    }
    return skipArrowBody(text, arrow + 2)
  }
  const identMatch = /^[A-Za-z_$][\w$]*/.exec(text.slice(cursor))
  if (!identMatch) {
    return null
  }
  let arrow = cursor + identMatch[0].length
  while (arrow < text.length && /\s/.test(text[arrow])) {
    arrow++
  }
  if (text[arrow] !== '=' || text[arrow + 1] !== '>') {
    return null
  }
  return skipArrowBody(text, arrow + 2)
}

/* 移除函数占位标记：解析后删除对应属性或数组项，未支持的回调回退 ECharts 默认行为 */
function removeUnsupportedFunctions(value: unknown): void {
  if (Array.isArray(value)) {
    for (let index = value.length - 1; index >= 0; index--) {
      if (value[index] === UNSUPPORTED_FUNCTION) {
        value.splice(index, 1)
      } else {
        removeUnsupportedFunctions(value[index])
      }
    }
    return
  }
  if (!value || typeof value !== 'object') {
    return
  }
  const record = value as Record<string, unknown>
  Object.keys(record).forEach((key) => {
    if (record[key] === UNSUPPORTED_FUNCTION) {
      delete record[key]
    } else {
      removeUnsupportedFunctions(record[key])
    }
  })
}

/* 将 JS 对象字面量转换为 JSON：补键名引号、单引号字符串转双引号、undefined 转 null、函数值转占位标记 */
function convertJsObjectToJson(text: string): string {
  let result = ''
  let index = 0
  while (index < text.length) {
    const char = text[index]
    if (char === '"') {
      const token = readDoubleQuoted(text, index)
      result += token.value
      index = token.next
      continue
    }
    if (char === "'") {
      const token = readSingleQuoted(text, index)
      result += token.value
      index = token.next
      continue
    }
    if (char === '`') {
      /* 模板字符串无法安全求值：整段转换失败，由调用方走错误降级 */
      throw new Error('template literal')
    }
    const functionEnd = skipFunctionExpression(text, index)
    if (functionEnd !== null) {
      result += JSON.stringify(UNSUPPORTED_FUNCTION)
      index = functionEnd
      continue
    }
    const arrowEnd = skipArrowFunction(text, index)
    if (arrowEnd !== null) {
      result += JSON.stringify(UNSUPPORTED_FUNCTION)
      index = arrowEnd
      continue
    }
    if (/[A-Za-z_$]/.test(char)) {
      const match = /^[A-Za-z_$][\w$]*/.exec(text.slice(index))
      const word = match ? match[0] : char
      let cursor = index + word.length
      while (cursor < text.length && /\s/.test(text[cursor])) {
        cursor++
      }
      const previous = previousNonSpace(result)
      if (text[cursor] === ':' && (previous === '{' || previous === ',')) {
        result += JSON.stringify(word)
        index = cursor
        continue
      }
      if (word === 'undefined') {
        result += 'null'
      } else {
        result += word
      }
      index += word.length
      continue
    }
    result += char
    index++
  }
  return result
}

/* 校验并过滤 series：没有可渲染的 series.type 时直接报错，避免 ECharts 内部异常 */
function validateSeries(option: Record<string, unknown>): void {
  const series = option.series
  if (series == null) {
    throw new Error(t('business.chat.echart.missingSeries'))
  }
  if (Array.isArray(series)) {
    const valid = series.filter(
      (item) => item !== null && typeof item === 'object' && typeof (item as Record<string, unknown>).type === 'string'
    )
    if (valid.length === 0) {
      throw new Error(t('business.chat.echart.invalidSeries'))
    }
    option.series = valid
    return
  }
  if (typeof series !== 'object' || typeof (series as Record<string, unknown>).type !== 'string') {
    throw new Error(t('business.chat.echart.invalidSeries'))
  }
}

/* 净化 tooltip HTML 模板：ECharts 默认按 HTML 渲染 tooltip，避免配置内注入脚本 */
function sanitizeTooltip(tooltip: unknown): void {
  if (Array.isArray(tooltip)) {
    tooltip.forEach(sanitizeTooltip)
    return
  }
  if (!tooltip || typeof tooltip !== 'object') {
    return
  }
  const record = tooltip as Record<string, unknown>
  if (typeof record.formatter === 'string') {
    record.formatter = DOMPurify.sanitize(record.formatter)
  }
}

/* 净化 tooltip 配置：顶层与 series 级 formatter 均需处理 */
function sanitizeOptionTooltip(option: Record<string, unknown>): void {
  sanitizeTooltip(option.tooltip)
  const series = option.series
  if (Array.isArray(series)) {
    series.forEach((item) => {
      if (item && typeof item === 'object') {
        sanitizeTooltip((item as Record<string, unknown>).tooltip)
      }
    })
    return
  }
  if (series && typeof series === 'object') {
    sanitizeTooltip((series as Record<string, unknown>).tooltip)
  }
}

/**
 * 解析 ECharts option 文本
 * @param code 代码块中的 JSON 配置
 * @returns 校验后的 ECharts option
 */
export function parseEChartsOption(code: string): EChartsCoreOption {
  const source = (code ?? '').trim()
  if (!source) {
    throw new Error(t('business.chat.echart.emptyConfig'))
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch {
    const cleaned = cleanEChartsSource(source)
    try {
      parsed = JSON.parse(cleaned)
    } catch {
      try {
        parsed = JSON.parse(convertJsObjectToJson(cleaned))
      } catch {
        throw new Error(t('business.chat.echart.invalidConfig'))
      }
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(t('business.chat.echart.invalidConfig'))
  }
  /* 移除不支持的函数回调：不执行配置内 JS，降级为 ECharts 默认交互 */
  removeUnsupportedFunctions(parsed)
  const option = parsed as Record<string, unknown>
  validateSeries(option)
  sanitizeOptionTooltip(option)
  return option as EChartsCoreOption
}

/* 判断坐标/图例边缘值是否已显式设置 */
function hasEdgeValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== 'auto'
}

/* 消解图例四边定位冲突：主题默认 top/left 与用户 bottom/right 同时存在时保留用户显式边 */
function normalizeLegend(option: Record<string, any>): void {
  const legend = option.legend
  if (!legend || typeof legend !== 'object' || Array.isArray(legend)) {
    return
  }
  const next: Record<string, any> = { ...legend }
  if (next.top === 'center') {
    next.top = 'middle'
  }
  if (next.top === 'bottom') {
    next.top = 'auto'
    if (!hasEdgeValue(next.bottom)) {
      next.bottom = 0
    }
  }
  if (hasEdgeValue(next.bottom) && !hasEdgeValue(next.top)) {
    next.top = 'auto'
  } else if (hasEdgeValue(next.top) && !hasEdgeValue(next.bottom)) {
    next.bottom = 'auto'
  } else if (hasEdgeValue(next.top) && hasEdgeValue(next.bottom)) {
    if (next.top === 0 || next.top === '0' || next.top === 'top') {
      next.top = 'auto'
    } else {
      next.bottom = 'auto'
    }
  }
  if (hasEdgeValue(next.right) && !hasEdgeValue(next.left)) {
    next.left = 'auto'
  } else if (hasEdgeValue(next.left) && !hasEdgeValue(next.right)) {
    next.right = 'auto'
  } else if (hasEdgeValue(next.left) && hasEdgeValue(next.right)) {
    if (next.left === 'center') {
      next.left = 'auto'
    } else {
      next.right = 'auto'
    }
  }
  option.legend = next
}

/**
 * 规范化 ECharts option：背景透明，并修正图例与主题默认值的定位冲突
 * @param option 解析后的原始 option
 */
export function normalizeEChartsOption(option: EChartsCoreOption): EChartsCoreOption {
  const next = option as Record<string, any>
  next.backgroundColor = 'transparent'
  normalizeLegend(next)
  return option
}
