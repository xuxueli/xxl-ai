/*
 * 系统保存服务：把工作区文件另存到用户选择的位置。
 *   - 源路径必须位于已登记本地根目录内，避免渲染层借保存能力读取任意文件；
 *   - 默认文件名取源文件名称，默认目录取系统下载目录。
 * @author xuxueli 2026-12-06
 */

import { copyFile, stat } from 'fs/promises'
import { basename, join, resolve } from 'path'
import { app, dialog } from 'electron'
import { t } from '@modules/common/main/i18n'
import { listLocalFileRoots } from '@modules/common/main/utils/localFileRoots'
import { isWithinRoot } from '@modules/common/main/utils/pathGuard'

/* 另存工作区文件：取消返回空串，成功返回目标路径 */
export async function saveFileToUser(path: string, suggestedName?: string): Promise<string> {
  const source = resolve(path)
  if (!listLocalFileRoots().some((root) => isWithinRoot(root, source))) {
    throw new Error(t('runtime.error.fileOutsideRoot'))
  }
  const info = await stat(source).catch(() => null)
  if (!info) {
    throw new Error(t('runtime.error.fileMissing'))
  }
  if (info.isDirectory()) {
    throw new Error(t('runtime.error.fileTargetIsDirSave'))
  }
  const result = await dialog.showSaveDialog({
    title: t('runtime.dialog.saveFileTitle'),
    defaultPath: join(app.getPath('downloads'), basename(suggestedName?.trim() || basename(source)))
  })
  if (result.canceled || !result.filePath) {
    return ''
  }
  await copyFile(source, result.filePath)
  return result.filePath
}
