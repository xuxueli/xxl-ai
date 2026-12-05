/**
 * 会话文件下载：统一 fetch → Blob → 浏览器保存，兼容服务端 JSON 错误响应。
 */
import { saveAs } from 'file-saver'
import { t } from '@/i18n'
import modal from '@/utils/modal'

/** 下载工作区文件：失败时给出可读提示 */
export async function downloadChatFile(url: string, name: string): Promise<void> {
  try {
    const response = await fetch(url)
    if (!response.ok) {
      let message = t('common.downloadFail')
      try {
        const data = (await response.json()) as { msg?: string }
        if (data?.msg) message = data.msg
      } catch {
        // 非 JSON 错误体：使用通用提示
      }
      throw new Error(message)
    }
    const blob = await response.blob()
    saveAs(blob, name)
  } catch (error) {
    modal.msgError(error instanceof Error ? error.message : t('common.downloadFail'))
  }
}
