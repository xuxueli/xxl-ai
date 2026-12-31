/*
 * 终端类内置工具：在项目目录内执行 shell 命令。
 *   - 命令策略（危险命令 / 越界写入）见 shellPolicy.ts；
 *   - 命令写入项目目录外的路径时，走与文件工具相同的越界审批；读取不触发审批；
 *   - 串行执行，用户终止时同步杀掉子进程；输出统一截断，避免大 buffer 常驻。
 *
 * @author xuxueli 2026-10-31
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import { exec, execFile } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import {
  WRITE_RESOURCE_PERMISSIONS,
  MAX_OUTPUT,
  describe,
  skillTrustedRoots,
  text,
  toolError,
  tr,
  type ToolContext,
  type ToolEntry
} from './toolkit'
import { detectDangerousCommand, findOutsideWriteTargets } from './shellPolicy'
import { guardPaths } from '../runtime/sandbox'

/* 运行时 PATH（主进程随每轮对话下发，供命令使用设置的 Node / Python 环境） */
let runtimePath: string | undefined

/* 设置运行时 PATH（每轮对话开始时由运行时进程调用） */
export function setRuntimePath(value?: string): void {
  runtimePath = value?.trim() || undefined
}

/* Windows 下优先探测 Git Bash（默认安装路径），未安装则回退系统默认 shell */
function locateGitBash(): string | undefined {
  if (process.platform !== 'win32') {
    return undefined
  }
  const programFiles = process.env.ProgramFiles
  if (!programFiles) {
    return undefined
  }
  const bash = join(programFiles, 'Git', 'bin', 'bash.exe')
  return existsSync(bash) ? bash : undefined
}

/* 构建终端类工具 */
export async function createShellTools(context: ToolContext): Promise<ToolEntry[]> {
  const { num, obj, opt, str } = await import('@earendil-works/pi-schema')
  const { rootDir } = context
  /* 技能库为完全信任目录：命令访问技能库不触发越界审批 */
  const trustedRoots = skillTrustedRoots(context)

  /* 执行命令：项目目录内执行 shell 并汇总 stdout/stderr，仅写入权限可用 */
  const bashTool: AgentTool = {
    name: 'bash',
    label: '执行命令',
    description: describe(
      '在项目目录内执行 shell 命令，返回 stdout / stderr；危险命令会被拦截，写入项目目录外需审批',
      'Run a shell command in the project directory and return stdout / stderr; dangerous commands are blocked and writes outside the project directory require approval.'
    ),
    parameters: obj({
      command: str({ description: '要执行的 shell 命令' }),
      timeout: opt(num({ description: '超时毫秒数，默认 60000' }))
    }),
    /* 与其他工具串行，避免命令与文件写入交错造成不确定结果 */
    executionMode: 'sequential',
    execute: async (_toolCallId, params, signal) => {
      const { command, timeout } = params as { command: string; timeout?: number }
      /* 危险命令先拦截：把原因回填给模型，由模型决定改用安全方式 */
      const danger = detectDangerousCommand(command)
      if (danger) {
        return {
          content: [
            {
              type: 'text' as const,
              text: tr(context, 'runtime.tool.dangerBlocked', [danger, command])
            }
          ],
          details: { blocked: true, reason: danger },
          isError: true
        }
      }
      /* 越界写入：一次工具调用的多个目标合并为一次审批（敏感目录由闸门统一拦截） */
      const outcome = await guardPaths({
        sessionId: context.sessionId,
        rootDir,
        targets: findOutsideWriteTargets(command, rootDir),
        action: 'command',
        tool: 'bash',
        language: context.language,
        resourcePermission: context.resourcePermission,
        command,
        trustedRoots
      })
      if (!outcome.allowed) {
        return toolError(outcome.reason ?? tr(context, 'runtime.tool.commandBlocked', [outcome.abs]))
      }
      const options = {
        cwd: rootDir,
        /* 使用设置中配置的 Node / Python 运行环境 */
        env: runtimePath ? { ...process.env, PATH: runtimePath } : process.env,
        timeout: timeout && timeout > 0 ? timeout : 60000,
        /* 输出最终会被截断到 50k 字符，限制收集上限避免大 buffer 常驻 */
        maxBuffer: 1024 * 1024 * 2,
        /* 用户点击终止时同步杀掉子进程，避免长时间占用 */
        signal
      }
      return new Promise<ReturnType<typeof text>>((resolvePromise) => {
        const onDone = (error: Error | null, stdout: string, stderr: string) => {
          const parts: string[] = []
          if (stdout) {
            parts.push(stdout)
          }
          if (stderr) {
            parts.push(`[stderr]\n${stderr}`)
          }
          if (error) {
            parts.push(
              signal?.aborted
                ? tr(context, 'runtime.tool.commandAborted')
                : tr(context, 'runtime.tool.commandExit', [error.message])
            )
          }
          const rawCode = error ? (error as NodeJS.ErrnoException).code : undefined
          const exitCode =
            typeof rawCode === 'number' ? rawCode : error ? 1 : 0
          resolvePromise(
            text(parts.join('\n') || tr(context, 'runtime.tool.commandNoOutput'), {
              exitCode,
              timedOut: Boolean(error && (error as { killed?: boolean }).killed),
              aborted: Boolean(signal?.aborted)
            })
          )
        }
        const gitBash = locateGitBash()
        if (gitBash) {
          /* Git Bash 使用 bash -c 直接执行，避免 Node 在 Windows 下追加 cmd 参数 */
          execFile(gitBash, ['-c', command], options, onDone)
        } else {
          exec(command, options, onDone)
        }
      })
    }
  }

  return [
    {
      meta: {
        group: 'fileTerminal',
        readOnly: false,
        resourcePermissions: WRITE_RESOURCE_PERMISSIONS,
        requiresApproval: true,
        maxOutput: MAX_OUTPUT
      },
      tool: bashTool
    }
  ]
}
