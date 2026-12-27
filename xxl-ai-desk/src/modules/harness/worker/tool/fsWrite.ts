/*
 * 文件写入类内置工具：写入、编辑。
 *   - 经统一沙箱闸门，越界路径触发主进程审批；
 *   - 写类工具串行执行，避免同文件并发读改写导致内容丢失。
 *
 * @author xuxueli 2026-10-31
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import { promises as fs } from 'fs'
import { dirname } from 'path'
import {
  WRITE_RESOURCE_PERMISSIONS,
  createGuard,
  describe,
  displayPath,
  text,
  toolError,
  tr,
  type ToolContext,
  type ToolEntry
} from './toolkit'

/* 构建文件写入类工具 */
export async function createFsWriteTools(context: ToolContext): Promise<ToolEntry[]> {
  const { bool, obj, opt, str } = await import('@earendil-works/pi-schema')
  const { rootDir } = context
  const guard = createGuard(context)

  /* 写入文件：创建或覆盖，自动创建父目录 */
  const writeFile: AgentTool = {
    name: 'write',
    label: '写入文件',
    description: describe(
      '创建或覆盖文件，自动创建父目录；写入超出权限范围会触发审批',
      'Create or overwrite a file and create parent directories as needed; writes outside the permission scope require approval.'
    ),
    parameters: obj({
      path: str({ description: '文件路径，相对项目目录或绝对路径' }),
      content: str({ description: '完整文件内容' })
    }),
    /* 写类工具串行执行：避免同文件并发读改写互相覆盖 */
    executionMode: 'sequential',
    execute: async (_toolCallId, params) => {
      const { path, content } = params as { path: string; content: string }
      const checked = await guard(path, 'write', 'write')
      if (!checked.ok) {
        return checked.result
      }
      try {
        await fs.mkdir(dirname(checked.abs), { recursive: true })
        await fs.writeFile(checked.abs, content, 'utf-8')
        return text(
          tr(context, 'runtime.tool.wroteFile', [
            displayPath(rootDir, checked.abs),
            content.length
          ]),
          { path: displayPath(rootDir, checked.abs), chars: content.length }
        )
      } catch (error) {
        return toolError(tr(context, 'runtime.tool.writeFailed', [(error as Error).message]))
      }
    }
  }

  /* 编辑文件：old_string → new_string 替换，可全量替换 */
  const editFile: AgentTool = {
    name: 'edit',
    label: '编辑文件',
    description: describe(
      '用 new_string 替换文件中的 old_string，要求逐字符精确匹配（含空白与缩进）；默认只替换首个，replace_all 为 true 时替换全部；写入超出权限范围会触发审批',
      'Replace an exact occurrence of old_string with new_string in a file (including whitespace and indentation). Only the first match is replaced by default; set replace_all to replace all; writes outside the permission scope require approval.'
    ),
    parameters: obj({
      path: str({ description: '文件路径，相对项目目录或绝对路径' }),
      old_string: str({ description: '待替换的原文，需精确匹配' }),
      new_string: str({ description: '替换后的文本' }),
      replace_all: opt(bool({ description: 'true 替换全部匹配项，默认仅替换首个' }))
    }),
    /* 写类工具串行执行：避免同文件并发读改写互相覆盖 */
    executionMode: 'sequential',
    execute: async (_toolCallId, params) => {
      const { path, old_string, new_string, replace_all } = params as {
        path: string
        old_string: string
        new_string: string
        replace_all?: boolean
      }
      /* 禁止空 old_string：includes('') 恒真，replace_all 会按字符间插入破坏文件；参数校验前置避免非法调用触发审批 */
      if (!old_string) {
        return toolError(tr(context, 'runtime.tool.editEmptyOldString'))
      }
      if (old_string === new_string) {
        return toolError(tr(context, 'runtime.tool.editSame'))
      }
      const checked = await guard(path, 'write', 'edit')
      if (!checked.ok) {
        return checked.result
      }
      try {
        const content = await fs.readFile(checked.abs, 'utf-8')
        if (!content.includes(old_string)) {
          return toolError(tr(context, 'runtime.tool.editNotFound'))
        }
        /* 函数式替换：防止 new_string 中的 $$ / $& / $` / $' 被解释为特殊替换模式 */
        let count = 1
        let updated: string
        if (replace_all) {
          const parts = content.split(old_string)
          count = parts.length - 1
          updated = parts.join(new_string)
        } else {
          updated = content.replace(old_string, () => new_string)
        }
        await fs.writeFile(checked.abs, updated, 'utf-8')
        return text(
          tr(context, 'runtime.tool.editedFile', [
            displayPath(rootDir, checked.abs),
            count
          ]),
          { path: displayPath(rootDir, checked.abs), replaced: count }
        )
      } catch (error) {
        return toolError(tr(context, 'runtime.tool.editFailed', [(error as Error).message]))
      }
    }
  }

  return [
    {
      meta: { group: 'fileTerminal', readOnly: false, resourcePermissions: WRITE_RESOURCE_PERMISSIONS, requiresApproval: true, maxOutput: 4000 },
      tool: writeFile
    },
    {
      meta: { group: 'fileTerminal', readOnly: false, resourcePermissions: WRITE_RESOURCE_PERMISSIONS, requiresApproval: true, maxOutput: 4000 },
      tool: editFile
    }
  ]
}
