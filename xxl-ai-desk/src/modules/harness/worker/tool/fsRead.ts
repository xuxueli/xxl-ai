/*
 * 文件读取类内置工具：读取文件。
 *   - 经统一沙箱闸门，越界路径触发主进程审批；
 *   - 图片按 image 内容块返回，非图片二进制只回传元信息，不写入乱码。
 *
 * @author xuxueli 2026-10-31
 */

import type { AgentTool } from '@earendil-works/pi-agent-core'
import { promises as fs } from 'fs'
import { imageMimeOf } from '@modules/common/shared/fileTypes'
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

/* 图片内联读取上限（与文件面板保持一致） */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024

/* 构建文件读取类工具 */
export async function createFsReadTools(context: ToolContext): Promise<ToolEntry[]> {
  const { num, obj, opt, str } = await import('@earendil-works/pi-schema')
  const { rootDir } = context
  const guard = createGuard(context)

  /* 读取文件：文本按行范围读取并加行号；图片返回 image 内容块 */
  const readFile: AgentTool = {
    name: 'read',
    label: '读取文件',
    description: describe(
      context,
      '读取文本文件（带行号），可用 offset / limit 指定行范围；图片返回图像，其它二进制仅返回元信息',
      'Read a text file with line numbers; offset / limit select a line range. Images return image content; other binaries return metadata only.'
    ),
    parameters: obj({
      path: str({ description: '文件路径，相对项目目录或绝对路径' }),
      offset: opt(num({ description: '起始行号，从 1 开始' })),
      limit: opt(num({ description: '读取行数，缺省读到文件末尾' }))
    }),
    execute: async (_toolCallId, params) => {
      const { path, offset, limit } = params as { path: string; offset?: number; limit?: number }
      const checked = await guard(path, 'read', 'read')
      if (!checked.ok) {
        return checked.result
      }
      try {
        const buffer = await fs.readFile(checked.abs)
        /* 含 NUL 视为二进制：图片按图像返回，其它只给元信息 */
        if (buffer.includes(0)) {
          const mimeType = imageMimeOf(checked.abs)
          if (!mimeType) {
            return toolError(tr(context, 'runtime.tool.binaryFile', [buffer.length]))
          }
          if (buffer.length > MAX_IMAGE_BYTES) {
            return toolError(
              tr(context, 'runtime.tool.imageTooLarge', [buffer.length, MAX_IMAGE_BYTES])
            )
          }
          return {
            content: [
              {
                type: 'text' as const,
                text: tr(context, 'runtime.tool.imageRead', [
                  displayPath(rootDir, checked.abs),
                  buffer.length
                ])
              },
              {
                type: 'image' as const,
                data: buffer.toString('base64'),
                mimeType
              }
            ],
            details: {
              path: displayPath(rootDir, checked.abs),
              bytes: buffer.length,
              mimeType
            }
          }
        }
        const lines = buffer.toString('utf-8').split('\n')
        const start = Math.max(0, (offset ?? 1) - 1)
        const end = limit && limit > 0 ? start + limit : lines.length
        const slice = lines.slice(start, end)
        const numbered = slice.map((line, index) => `${start + index + 1}\t${line}`).join('\n')
        return text(numbered || tr(context, 'runtime.tool.emptyFile'), {
          path: displayPath(rootDir, checked.abs),
          totalLines: lines.length,
          startLine: start + 1,
          endLine: Math.min(end, lines.length)
        })
      } catch (error) {
        return toolError(tr(context, 'runtime.tool.readFailed', [(error as Error).message]))
      }
    }
  }

  return [
    {
      meta: { group: 'fileTerminal', readOnly: true, resourcePermissions: ALL_RESOURCE_PERMISSIONS, maxOutput: MAX_OUTPUT },
      tool: readFile
    }
  ]
}
