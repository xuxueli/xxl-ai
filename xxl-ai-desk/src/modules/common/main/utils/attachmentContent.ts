/*
 * 会话附件模型输入构建：工作区路径块与多模态图片内容块（chat / harness 共用）。
 * @author xxl-ai 2026-12-19
 */

import { readFileSync, statSync } from 'fs'
import { relative, resolve } from 'path'
import { t } from '@modules/common/main/i18n'
import { assertInside } from '@modules/common/main/utils/pathGuard'
import { imageMimeOf, type WorkspaceFile } from '@modules/common/shared/fileTypes'
import type { ModelImageContent } from '@modules/common/shared/model'

/* 图片附件内联上限（与文件读取工具保持一致） */
const MAX_INLINE_IMAGE_BYTES = 10 * 1024 * 1024

/* 附件构建结果：给模型的文本与内联图片 */
export interface AttachmentPrompt {
  /* 附带路径块的本轮文本 */
  text: string
  /* 多模态模型可用的图片内容块 */
  images: ModelImageContent[]
}

/* 附件 → 模型可读的路径块（相对项目根目录） */
function attachmentPathBlock(content: string, attachments: WorkspaceFile[], root: string): string {
  if (attachments.length === 0) {
    return content
  }
  const lines = attachments.map((item) => {
    const path = root ? relative(root, item.path) : item.path
    return `- \`${path.replace(/\\/g, '/')}\``
  })
  const block = t('common.attachBlock', [lines.join('\n')])
  return content ? `${content}\n\n${block}` : block
}

/* 读取单张图片附件：工作区内、非图片、超限或读取失败返回 null */
function readImageContent(item: WorkspaceFile, root: string): ModelImageContent | null {
  const mimeType = imageMimeOf(item.path)
  if (!mimeType) {
    return null
  }
  try {
    const target = resolve(item.path)
    assertInside(root, target)
    const info = statSync(target)
    if (!info.isFile() || info.size > MAX_INLINE_IMAGE_BYTES) {
      return null
    }
    return {
      type: 'image',
      data: readFileSync(target).toString('base64'),
      mimeType
    }
  } catch {
    /* 文件已删除、越界或不可读：回退为路径提示 */
    return null
  }
}

/* 构建附件输入：多模态图片直接内联，其余附件仅提供工作区路径 */
export function buildAttachmentPrompt(
  content: string,
  attachments: WorkspaceFile[],
  root: string,
  multimodal: boolean
): AttachmentPrompt {
  const images: ModelImageContent[] = []
  const pathAttachments: WorkspaceFile[] = []
  for (const item of attachments) {
    const image = multimodal ? readImageContent(item, root) : null
    if (image) {
      images.push(image)
    } else {
      pathAttachments.push(item)
    }
  }
  return {
    text: attachmentPathBlock(content, pathAttachments, root),
    images
  }
}
