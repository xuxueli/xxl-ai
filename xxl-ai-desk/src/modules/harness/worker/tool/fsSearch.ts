/*
 * 文件搜索类内置工具：只读查找文件（glob）与检索内容（grep）。
 *   - 经统一沙箱闸门，只读动作全局放行；
 *   - 固定忽略常见产物目录与符号链接，跳过二进制文件，限制遍历总量与耗时；
 *   - 结果受 limit 与单行截断约束，避免大输出灌爆上下文。
 *
 * @author xuxueli 2026-12-31
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import { promises as fs } from 'fs'
import { basename, relative, sep } from 'path'
import {
  ALL_RESOURCE_PERMISSIONS,
  MAX_OUTPUT,
  createGuard,
  describe,
  displayPath,
  text,
  toolError,
  tr,
  type ToolContext,
  type ToolEntry
} from './toolkit'

/* 默认忽略目录：依赖、构建产物与版本库元数据 */
const IGNORE_DIRS = new Set(['.git', 'node_modules', 'target', 'dist', 'build'])
/* 单次搜索最多访问的文件/目录条目数 */
const MAX_VISITED = 20000
/* 单次搜索最长耗时（毫秒） */
const MAX_SEARCH_MS = 8000
/* 单个文件参与 grep 的体积上限（字节） */
const MAX_FILE_BYTES = 2 * 1024 * 1024
/* grep 单行展示最大字符数 */
const MAX_LINE_CHARS = 300
/* 默认返回条数上限 */
const DEFAULT_GLOB_LIMIT = 100
const DEFAULT_GREP_LIMIT = 60

/* 通配符转正则：支持 * / ** / ?，不依赖外部依赖 */
function globToRegExp(pattern: string): RegExp {
  const source = pattern.replace(/\\/g, '/').replace(/^\.\//, '')
  let regex = ''
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '*') {
      if (source[index + 1] === '*') {
        /* 双星号加斜杠匹配任意层级目录，双星号单独出现匹配任意字符 */
        if (source[index + 2] === '/') {
          regex += '(?:.*/)?'
          index += 2
        } else {
          regex += '.*'
          index += 1
        }
      } else {
        regex += '[^/]*'
      }
      continue
    }
    if (char === '?') {
      regex += '[^/]'
      continue
    }
    regex += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${regex}$`, 'i')
}

/* 匹配相对路径：无斜杠的模式同时匹配文件名 */
function matchGlob(matcher: RegExp, pattern: string, relativePath: string): boolean {
  if (matcher.test(relativePath)) {
    return true
  }
  return !pattern.includes('/') && matcher.test(basename(relativePath))
}

/* 构造内容匹配器：字面量或正则，可选区分大小写 */
function createMatcher(pattern: string, caseSensitive: boolean, regex: boolean): (line: string) => boolean {
  if (regex) {
    const compiled = new RegExp(pattern, caseSensitive ? '' : 'i')
    return (line) => compiled.test(line)
  }
  const needle = caseSensitive ? pattern : pattern.toLowerCase()
  return (line) => (caseSensitive ? line : line.toLowerCase()).includes(needle)
}

/* 相对根目录的 POSIX 路径 */
function toPosix(rootDir: string, abs: string): string {
  return relative(rootDir, abs).split(sep).join('/') || basename(abs)
}

/* 遍历停止原因：条数上限 / 遍历上限 / 超时 / 用户终止 */
interface WalkResult {
  limitReached: boolean
  visitedLimit: boolean
  timedOut: boolean
  aborted: boolean
}

/* 遍历目录并收集目标路径（受总量、耗时与终止信号约束） */
async function collectFiles(
  rootAbs: string,
  signal: AbortSignal | undefined,
  onFile: (abs: string, rel: string) => Promise<boolean>
): Promise<WalkResult> {
  const deadline = Date.now() + MAX_SEARCH_MS
  let visited = 0
  const stack: Array<{ abs: string; rel: string }> = [{ abs: rootAbs, rel: '' }]
  while (stack.length > 0) {
    if (signal?.aborted) {
      return { limitReached: false, visitedLimit: false, timedOut: false, aborted: true }
    }
    if (Date.now() > deadline) {
      return { limitReached: false, visitedLimit: false, timedOut: true, aborted: false }
    }
    const current = stack.pop()
    if (!current) {
      break
    }
    let entries
    try {
      entries = await fs.readdir(current.abs, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (signal?.aborted) {
        return { limitReached: false, visitedLimit: false, timedOut: false, aborted: true }
      }
      if (entry.isSymbolicLink()) {
        continue
      }
      visited += 1
      if (visited > MAX_VISITED) {
        return { limitReached: false, visitedLimit: true, timedOut: false, aborted: false }
      }
      const abs = `${current.abs}${sep}${entry.name}`
      const rel = current.rel ? `${current.rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) {
          stack.push({ abs, rel })
        }
        continue
      }
      if (entry.isFile() && !(await onFile(abs, rel))) {
        return { limitReached: true, visitedLimit: false, timedOut: false, aborted: false }
      }
    }
  }
  return { limitReached: false, visitedLimit: false, timedOut: false, aborted: false }
}

/* 构建文件搜索类工具 */
export async function createFsSearchTools(context: ToolContext): Promise<ToolEntry[]> {
  const { bool, num, obj, opt, str } = await import('@earendil-works/pi-schema')
  const { rootDir } = context
  const guard = createGuard(context)

  /* 查找文件：按路径通配符返回匹配文件 */
  const globTool: AgentTool = {
    name: 'glob',
    label: '查找文件',
    description: describe(
      '只读按路径通配符查找文件（如 **/*.ts），返回匹配文件列表；默认忽略 .git / node_modules / target / dist / build，跳过符号链接。',
      'Read-only file search by path wildcard (e.g. **/*.ts), returning matching file paths; ignores .git / node_modules / target / dist / build and skips symbolic links by default.'
    ),
    parameters: obj({
      pattern: str({ description: '路径通配符，如 **/*.ts、src/**/*.vue' }),
      path: opt(str({ description: '搜索根目录，相对项目目录或绝对路径，默认项目目录' })),
      limit: opt(num({ description: '返回条数上限，默认 100' }))
    }),
    execute: async (_toolCallId, params, signal) => {
      const { pattern, path, limit } = params as { pattern: string; path?: string; limit?: number }
      if (!pattern || !pattern.trim()) {
        return toolError(tr(context, 'runtime.tool.searchPatternRequired'))
      }
      const checked = await guard(path, 'read', 'glob')
      if (!checked.ok) {
        return checked.result
      }
      const searchRoot = checked.abs
      const maxResults = limit && limit > 0 ? Math.max(1, Math.floor(limit)) : DEFAULT_GLOB_LIMIT
      const matcher = globToRegExp(pattern)
      try {
        const rootStat = await fs.stat(searchRoot)
        const results: string[] = []
        let limitReached = false
        let visitedLimit = false
        let timedOut = false
        const handleFile = async (abs: string, rel: string): Promise<boolean> => {
          if (!matchGlob(matcher, pattern, rel)) {
            return true
          }
          results.push(toPosix(rootDir, abs))
          if (results.length >= maxResults) {
            limitReached = true
            return false
          }
          return true
        }
        if (rootStat.isFile()) {
          await handleFile(searchRoot, toPosix(rootDir, searchRoot))
        } else if (rootStat.isDirectory()) {
          const walked = await collectFiles(searchRoot, signal, handleFile)
          limitReached = limitReached || walked.limitReached
          visitedLimit = walked.visitedLimit
          timedOut = walked.timedOut
          if (walked.aborted) {
            return toolError(tr(context, 'runtime.tool.commandAborted'))
          }
        } else {
          return toolError(tr(context, 'runtime.tool.searchFailed', ['不是文件或目录']))
        }
        const details = {
          path: displayPath(rootDir, searchRoot),
          count: results.length,
          truncated: limitReached || visitedLimit || timedOut
        }
        if (results.length === 0) {
          return text(tr(context, 'runtime.tool.searchNoMatch'), details)
        }
        const notes: string[] = []
        if (limitReached) {
          notes.push(tr(context, 'runtime.tool.searchLimitReached', [maxResults]))
        }
        if (visitedLimit) {
          notes.push(tr(context, 'runtime.tool.searchVisitedLimit', [MAX_VISITED]))
        }
        if (timedOut) {
          notes.push(tr(context, 'runtime.tool.searchTimedOut'))
        }
        const body = notes.length > 0 ? `${results.join('\n')}\n\n${notes.join('\n')}` : results.join('\n')
        return text(body, details)
      } catch (error) {
        return toolError(tr(context, 'runtime.tool.searchFailed', [(error as Error).message]))
      }
    }
  }

  /* 检索内容：在文件内容中匹配文本或正则并返回 file:line:text */
  const grepTool: AgentTool = {
    name: 'grep',
    label: '搜索内容',
    description: describe(
      '只读检索文件内容，返回 file:line:text；默认按字面量匹配且不区分大小写，regex=true 按正则解析；默认忽略 .git / node_modules / target / dist / build，跳过二进制文件。',
      'Read-only content search returning file:line:text; matches literally and case-insensitively by default, or as a regex when regex=true; ignores .git / node_modules / target / dist / build and skips binary files by default.'
    ),
    parameters: obj({
      pattern: str({ description: '要检索的文本或正则' }),
      path: opt(str({ description: '搜索根目录，相对项目目录或绝对路径，默认项目目录' })),
      glob: opt(str({ description: '按通配符过滤文件名，如 **/*.ts' })),
      case_sensitive: opt(bool({ description: '是否区分大小写，默认 false' })),
      regex: opt(bool({ description: 'pattern 是否按正则解析，默认 false 按字面量' })),
      limit: opt(num({ description: '返回条数上限，默认 60' }))
    }),
    execute: async (_toolCallId, params, signal) => {
      const { pattern, path, glob, case_sensitive, regex, limit } = params as {
        pattern: string
        path?: string
        glob?: string
        case_sensitive?: boolean
        regex?: boolean
        limit?: number
      }
      if (!pattern || !pattern.trim()) {
        return toolError(tr(context, 'runtime.tool.searchPatternRequired'))
      }
      const checked = await guard(path, 'read', 'grep')
      if (!checked.ok) {
        return checked.result
      }
      const searchRoot = checked.abs
      const maxResults = limit && limit > 0 ? Math.max(1, Math.floor(limit)) : DEFAULT_GREP_LIMIT
      let matcher: (line: string) => boolean
      try {
        matcher = createMatcher(pattern, Boolean(case_sensitive), Boolean(regex))
      } catch (error) {
        return toolError(tr(context, 'runtime.tool.searchInvalidPattern', [(error as Error).message]))
      }
      const globMatcher = glob ? globToRegExp(glob) : undefined
      try {
        const rootStat = await fs.stat(searchRoot)
        const results: string[] = []
        let limitReached = false
        let visitedLimit = false
        let timedOut = false
        let fileCount = 0
        const handleFile = async (abs: string, rel: string): Promise<boolean> => {
          if (glob && globMatcher && !matchGlob(globMatcher, glob, rel)) {
            return true
          }
          fileCount += 1
          let buffer: Buffer
          try {
            const stat = await fs.stat(abs)
            if (stat.size > MAX_FILE_BYTES) {
              return true
            }
            buffer = await fs.readFile(abs)
          } catch {
            return true
          }
          /* 含 NUL 视为二进制文件，跳过 */
          if (buffer.includes(0)) {
            return true
          }
          const lines = buffer.toString('utf-8').split('\n')
          for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index].replace(/\r$/, '')
            if (!matcher(line)) {
              continue
            }
            const shown = line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line
            results.push(`${toPosix(rootDir, abs)}:${index + 1}:${shown}`)
            if (results.length >= maxResults) {
              limitReached = true
              return false
            }
          }
          return true
        }
        if (rootStat.isFile()) {
          await handleFile(searchRoot, toPosix(rootDir, searchRoot))
        } else if (rootStat.isDirectory()) {
          const walked = await collectFiles(searchRoot, signal, handleFile)
          limitReached = limitReached || walked.limitReached
          visitedLimit = walked.visitedLimit
          timedOut = walked.timedOut
          if (walked.aborted) {
            return toolError(tr(context, 'runtime.tool.commandAborted'))
          }
        } else {
          return toolError(tr(context, 'runtime.tool.searchFailed', ['不是文件或目录']))
        }
        const details = {
          path: displayPath(rootDir, searchRoot),
          count: results.length,
          files: fileCount,
          truncated: limitReached || visitedLimit || timedOut
        }
        if (results.length === 0) {
          return text(tr(context, 'runtime.tool.searchNoMatch'), details)
        }
        const notes: string[] = []
        if (limitReached) {
          notes.push(tr(context, 'runtime.tool.searchLimitReached', [maxResults]))
        }
        if (visitedLimit) {
          notes.push(tr(context, 'runtime.tool.searchVisitedLimit', [MAX_VISITED]))
        }
        if (timedOut) {
          notes.push(tr(context, 'runtime.tool.searchTimedOut'))
        }
        const body = notes.length > 0 ? `${results.join('\n')}\n\n${notes.join('\n')}` : results.join('\n')
        return text(body, details)
      } catch (error) {
        return toolError(tr(context, 'runtime.tool.searchFailed', [(error as Error).message]))
      }
    }
  }

  const meta = {
    group: 'fileTerminal' as const,
    readOnly: true,
    resourcePermissions: ALL_RESOURCE_PERMISSIONS,
    maxOutput: MAX_OUTPUT
  }
  return [
    { meta, tool: globTool },
    { meta, tool: grepTool }
  ]
}
