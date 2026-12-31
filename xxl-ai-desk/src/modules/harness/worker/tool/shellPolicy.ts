/*
 * 终端命令策略：危险命令识别与越界写入解析（纯函数，便于单测与复用）。
 *   - 危险命令：命中即拒绝，覆盖删根 / 格式化 / 提权 / 远端脚本直执行等；
 *   - 越界写入：只识别「写入用途」的静态路径——重定向目标、写类命令的文件操作数、
 *     显式输出参数；读取操作数全局放行，不参与审批；
 *   - cd / pushd 只更新作用域目录：切换后相对路径按新目录解析，仅在出现「写入用途」
 *     路径且越界时才触发审批（纯读取命令不审批，不靠只读命令白名单判断）；
 *   - 代码文本（heredoc 正文、sed 地址表达式、正则、注释、URL）不是路径；
 *   - 动态展开（$VAR / 命令替换）不参与判定；
 *   - 无害设备路径（/dev/null 等）与卷根目录（/、C:\）不算越界写入目标。
 *
 * @author xuxueli 2026-10-31
 */

import { homedir } from 'os'
import { basename, isAbsolute, join, parse, resolve } from 'path'
import { outsidePath } from '../runtime/sandbox'

/* 无害设备路径：只做输出丢弃 / 回显，不写真实文件，无需越界审批 */
const HARMLESS_DEVICE_PATHS = new Set(['/dev/null', '/dev/stdin', '/dev/stdout', '/dev/stderr'])

/* 重定向操作符：分词时每个 > 单独成 token，其后一个 token 是写入目标 */
const REDIRECT_TOKEN = '>'

/* 显式输出参数：值即写入目标（只收长参数，避免 -o / -O 在不同命令里含义冲突） */
const OUTPUT_FLAGS = new Set([
  '--output',
  '--output-dir',
  '--output-file',
  '--out',
  '--outfile',
  '--dest',
  '--destination',
  '--target-directory'
])

/* 写类命令：所有文件操作数都是写入目标（删除 / 创建 / 改属性 / 写文件） */
const WRITE_OPERAND_COMMANDS = new Set([
  'rm',
  'unlink',
  'rmdir',
  'mkdir',
  'touch',
  'truncate',
  'chmod',
  'chown',
  'chgrp',
  'chflags',
  'xattr',
  'tee',
  'shred',
  'mkfifo',
  'mknod'
])

/* 写类命令：最后一个文件操作数是写入目标（复制 / 移动 / 链接 / 同步） */
const WRITE_DEST_COMMANDS = new Set(['cp', 'mv', 'ln', 'install', 'rsync', 'ditto'])

/* 就地改写类命令：带 -i / --in-place 时文件操作数都是写入目标 */
const IN_PLACE_COMMANDS = new Set(['sed', 'perl', 'ruby', 'gsed'])

/* find 的写副作用参数：-delete 删除文件，-exec / -ok 及其变体可执行任意写命令 */
const FIND_WRITE_FLAGS = new Set(['-delete', '-exec', '-execdir', '-ok', '-okdir'])

/* 是否为无害设备路径（仅标准输入 / 输出 / 错误三个文件描述符，避免放行任意 fd） */
function isHarmlessDevice(absPath: string): boolean {
  return HARMLESS_DEVICE_PATHS.has(absPath) || /^\/dev\/fd\/[012]$/.test(absPath)
}

/*
 * 是否为卷根目录（/、C:\）：裸根目录只能作为「作用范围」参数（df /、du -s /、tmutil ... /），
 * 无法指向具体文件，不构成越界写入；真正的删根 / 改根权限由危险命令规则拦截。
 */
function isVolumeRoot(absPath: string): boolean {
  return parse(absPath).root === absPath
}

/* 危险命令规则：命中即拦截，返回可读原因 */
const DANGEROUS_RULES: Array<{ pattern: RegExp; reason: string }> = [
  {
    /* rm -rf /、rm -rf ~、rm -rf /* 等根目录/家目录递归删除 */
    pattern: /\brm\s+(-[a-z]*[rf][a-z]*\s+)+(\/|~|\$HOME|\/\*|\.\.)(\s|$|\/)/i,
    reason: '递归删除根目录或家目录'
  },
  {
    /* 格式化文件系统 / 写裸设备 */
    pattern: /\bmkfs(\.\w+)?\b|\bdd\b[^\n]*\bof=\/dev\//i,
    reason: '格式化磁盘或写入块设备'
  },
  {
    /* 关机、重启、停机 */
    pattern: /\b(shutdown|reboot|poweroff|halt)\b/i,
    reason: '关机或重启系统'
  },
  {
    /* 全局放开权限 / 改根目录属主 */
    pattern: /\bchmod\s+(-[a-z]+\s+)*0?777\s+\/(\s|$)/i,
    reason: '放开根目录写权限'
  },
  {
    /* 提权执行：交由用户手动确认（允许前置空白） */
    pattern: /(^|[;&|]\s*)\s*sudo\b/i,
    reason: '需要提权（sudo）'
  },
  {
    /* 重定向覆盖系统目录（/dev/null 等无害设备除外） */
    pattern:
      />\s*\/(etc|usr|bin|sbin|boot|dev|var|System)\/(?!null\b|stdin\b|stdout\b|stderr\b|fd\/[012]\b)/i,
    reason: '覆盖系统目录文件'
  },
  {
    /* 下载后直接交给 shell 执行 */
    pattern: /\b(curl|wget)\b[^\n]*\|\s*(sudo\s+)?(ba|z|k)?sh\b/i,
    reason: '下载内容直接交给 shell 执行'
  },
  {
    /* fork 炸弹 */
    pattern: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
    reason: 'fork 炸弹'
  }
]

/* 检测危险命令：命中返回原因，未命中返回 null */
export function detectDangerousCommand(command: string): string | null {
  const value = command.trim()
  if (!value) {
    return null
  }
  for (const rule of DANGEROUS_RULES) {
    if (rule.pattern.test(value)) {
      return rule.reason
    }
  }
  return null
}

/* 从一行里识别 heredoc 起始标记；引号内的 << 不算标记 */
function heredocMarker(line: string): { delimiter: string; stripIndent: boolean } | null {
  let quote = ''
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (quote) {
      if (char === quote) {
        quote = ''
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char !== '<' || line[index + 1] !== '<') {
      continue
    }
    const match = /^<<(-?)\s*(['"]?)([A-Za-z_][\w-]*)\2/.exec(line.slice(index))
    if (match) {
      return { delimiter: match[3], stripIndent: match[1] === '-' }
    }
  }
  return null
}

/*
 * 去掉 heredoc 正文：<<'EOF' 与结束标记 EOF 之间是文件正文 / 脚本内容，
 * 其中出现的「/」「a/b」等片段不是命令访问的路径，不参与越界判定。
 */
function stripHeredocs(command: string): string {
  const lines = command.split('\n')
  const kept: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    kept.push(line)
    const marker = heredocMarker(line)
    if (!marker) {
      continue
    }
    /* 跳过正文，只保留结束标记行，避免正文参与后续分词 */
    for (index += 1; index < lines.length; index += 1) {
      const body = marker.stripIndent ? lines[index].replace(/^\t+/, '') : lines[index]
      if (body === marker.delimiter) {
        kept.push(lines[index])
        break
      }
    }
  }
  return kept.join('\n')
}

/* 按未加引号的 ; | & 与换行切分命令段：段内才能确定命令名与参数归属 */
function splitSegments(command: string): string[] {
  const segments: string[] = []
  let current = ''
  let quote = ''
  for (const char of command) {
    if (quote) {
      current += char
      if (char === quote) {
        quote = ''
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ';' || char === '|' || char === '&' || char === '\n' || char === '\r') {
      segments.push(current)
      current = ''
      continue
    }
    current += char
  }
  segments.push(current)
  return segments
}

/* 简易分词：按空白切分并保留引号内容，> < 单独成 token（命令段已按 ; | & 切分） */
function tokenize(segment: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote = ''
  for (const char of segment) {
    if (quote) {
      if (char === quote) {
        quote = ''
      } else if (char === '\n' || char === '\r') {
        /* 未闭合引号止于行尾：避免一行代码把后续多行文本吞成一个「路径」 */
        quote = ''
        current = ''
      } else {
        current += char
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    if (char === '>' || char === '<') {
      if (current) {
        tokens.push(current)
        current = ''
      }
      tokens.push(char)
      continue
    }
    current += char
  }
  if (current) {
    tokens.push(current)
  }
  return tokens
}

/* sed / awk 地址表达式是脚本文本，不是本地路径 */
function isAddressExpression(value: string): boolean {
  /* 范围地址：/re1/,/re2/，可带结束命令字母（/re1/,/re2/p、/re1/,/re2/!d） */
  if (/^\/[^/\n]*\/\s*,\s*\/[^/\n]*\/[0-9]*[a-zA-Z]*!?$/.test(value)) {
    return true
  }
  /* 单地址 + 命令字母：/re/p、/re/10d、/re/!d */
  return /^\/[^/\n]*\/[0-9]*!?[a-zA-Z=]{1,3}$/.test(value)
}

/* 是否为「像路径」的 token：命令里的代码文本、注释、URL 等不能当作越界路径 */
function looksLikePath(value: string): boolean {
  /* 多行文本（脚本正文 / heredoc 残留）不是路径 */
  if (/[\r\n]/.test(value)) {
    return false
  }
  /* 转义换行等代码片段（"\nconst x = ..."）不是路径 */
  if (/\\[nrt]/.test(value)) {
    return false
  }
  /* 注释（// /* *\/）与协议地址（http:// 等）不是本地路径 */
  if (/^\/[/*]/.test(value) || /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value)) {
    return false
  }
  /* 正则 / 脚本元字符（| = ! {} ()）只出现在命令文本（grep 正则、awk 程序）里，路径操作数不携带 */
  if (/[|=!{}()]/.test(value)) {
    return false
  }
  /* sed / awk 地址表达式（/re1/,/re2/p 等）是脚本文本，不是路径 */
  if (isAddressExpression(value)) {
    return false
  }
  /* sed 替换表达式（s/a/b/、y/a/b/）是脚本文本，不是路径 */
  if (/^[sy]\/[^/\n]*\/[^/\n]*\/[A-Za-z]*$/.test(value)) {
    return false
  }
  /* 句首斜杠紧跟空白属于正文，不是路径 */
  if (/^[~/]+\s/.test(value)) {
    return false
  }
  /* 超过文件系统路径长度上限的文本不是路径 */
  return value.length <= 512
}

/* 把 token 解析为绝对路径（相对路径基于当前作用域目录）；非静态路径（命令替换 / 变量展开）返回空串 */
function absoluteToken(cwd: string, token: string): string {
  const value = token.replace(/^['"]|['"]$/g, '')
  if (!value || /\$|`/.test(value) || !looksLikePath(value)) {
    return ''
  }
  if (value === '~' || value.startsWith('~/')) {
    return join(homedir(), value.slice(1))
  }
  if (isAbsolute(value)) {
    return value
  }
  /* 相对路径（含裸文件名与 ../）一律按当前作用域解析：裸文件名在作用域位于项目外时同样是越界目标 */
  return resolve(cwd, value)
}

/*
 * 识别命令中「写入」项目目录之外的静态路径：
 *   - 重定向目标（>）与显式输出参数（--output / of=）；
 *   - 写类命令的文件操作数（删除 / 创建 / 复制 / 就地改写）；
 *   - cd / pushd 只更新作用域目录：作用域在项目外时，后续相对路径按新目录解析后再判越界。
 * 读取操作数全局放行，不参与判定；返回去重后的全部命中。
 */
export function findOutsideWriteTargets(command: string, rootDir: string): string[] {
  const hits = new Set<string>()
  let cwd = rootDir
  const check = (token: string | undefined): void => {
    if (!token) {
      return
    }
    const abs = absoluteToken(cwd, token)
    /* 无害设备路径（/dev/null 等）与卷根目录（/、C:\）不产生越界命中 */
    if (!abs || isHarmlessDevice(abs) || isVolumeRoot(abs)) {
      return
    }
    const outside = outsidePath(rootDir, abs)
    if (outside) {
      hits.add(outside)
    }
  }

  for (const segment of splitSegments(stripHeredocs(command))) {
    const tokens = tokenize(segment)
    if (tokens.length === 0) {
      continue
    }
    const commandName = basename(tokens[0]).toLowerCase()
    /* 重定向目标与显式输出参数：明确的写入（含 `> file` 这种无命令名的写法） */
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index]
      if (token === REDIRECT_TOKEN || OUTPUT_FLAGS.has(token)) {
        check(tokens[index + 1])
        continue
      }
      if (token.startsWith('of=')) {
        check(token.slice(3))
        continue
      }
      /* --output=/path 形式：参数名单独成 token，值紧跟等号 */
      const equal = token.indexOf('=')
      if (equal > 0 && OUTPUT_FLAGS.has(token.slice(0, equal))) {
        check(token.slice(equal + 1))
      }
    }
    /* cd / pushd 只更新作用域目录：无参数等同回到家目录，无法静态解析的目标（- / 动态展开）保持原作用域 */
    if (commandName === 'cd' || commandName === 'pushd') {
      const target = tokens[1]
      if (target && target !== '-') {
        const next = absoluteToken(cwd, target)
        if (next) {
          cwd = next
        }
      } else if (target === undefined) {
        cwd = homedir()
      }
      continue
    }
    /* 文件操作数：跳过参数、重定向目标与输出参数值 */
    const operands: string[] = []
    for (let index = 1; index < tokens.length; index += 1) {
      const token = tokens[index]
      if (token === REDIRECT_TOKEN || token === '<' || OUTPUT_FLAGS.has(token)) {
        index += 1
        continue
      }
      if (token.startsWith('-') || token.startsWith('of=')) {
        continue
      }
      operands.push(token)
    }
    /* find 带写副作用参数（-delete / -exec 等）：起始搜索路径即写入范围，按作用域判定 */
    if (commandName === 'find' && tokens.slice(1).some((token) => FIND_WRITE_FLAGS.has(token))) {
      const searchPaths: string[] = []
      for (let index = 1; index < tokens.length && !tokens[index].startsWith('-'); index += 1) {
        searchPaths.push(tokens[index])
      }
      const targets = searchPaths.length > 0 ? searchPaths : ['.']
      targets.forEach(check)
      continue
    }
    /* 删除 / 创建 / 改属性 / 就地改写 / find -delete：全部操作数都是写入目标 */
    const writesAll =
      WRITE_OPERAND_COMMANDS.has(commandName) ||
      tokens.includes('-delete') ||
      (IN_PLACE_COMMANDS.has(commandName) && tokens.some((token) => /^(-i|--in-place)/.test(token)))
    if (writesAll) {
      operands.forEach(check)
      continue
    }
    /* 复制 / 移动 / 链接 / 同步：目标目录（-t）或最后一个操作数是写入目标 */
    if (WRITE_DEST_COMMANDS.has(commandName)) {
      const targetIndex = tokens.findIndex((token) => token === '-t' || token === '--target-directory')
      if (targetIndex >= 0) {
        check(tokens[targetIndex + 1])
      } else {
        check(operands[operands.length - 1])
      }
    }
  }
  return [...hits]
}
