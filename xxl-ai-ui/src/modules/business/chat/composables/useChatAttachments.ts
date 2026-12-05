/**
 * 会话待发送附件：上传到工作区 tmp、移除时回收副本、切换会话时清空。
 */
import { ref } from 'vue'
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { isUploadName } from '@/utils/fileTypes'
import { chatApi } from '../api'
import type { SessionAttachment } from '@/modules/business/session/types'

/** 单文件上传上限，与后端 multipart 配置一致 */
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

export function useChatAttachments(getUuid: () => string, getVisitorId: () => string) {
  const attachments = ref<SessionAttachment[]>([])
  const uploading = ref(false)

  /** 选择文件后逐个上传：失败的文件跳过，已成功的不回滚 */
  async function addFiles(files: File[]): Promise<void> {
    const uuid = getUuid()
    const visitorId = getVisitorId()
    if (!uuid || !visitorId) {
      modal.msgWarning(t('business.chat.toolPanel.needVisitor'))
      return
    }
    uploading.value = true
    try {
      /* 同名同体积视为同一文件：已添加或本轮重复选择时提示并跳过，避免生成多余 tmp 副本 */
      const existingKeys = new Set(attachments.value.map((item) => `${item.name}\u0000${item.size}`))
      for (const file of files) {
        if (!isUploadName(file.name)) {
          modal.msgWarning(t('business.chat.fileTypeTip'))
          continue
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          modal.msgWarning(t('business.chat.fileSizeTip'))
          continue
        }
        const key = `${file.name}\u0000${file.size}`
        if (existingKeys.has(key)) {
          modal.msgWarning(t('business.chat.fileDuplicate', [file.name]))
          continue
        }
        try {
          const response = await chatApi.uploadFile(uuid, visitorId, file)
          attachments.value = [...attachments.value, response.data]
          existingKeys.add(key)
        } catch {
          // 请求层已提示失败原因，这里跳过该文件
        }
      }
    } finally {
      uploading.value = false
    }
  }

  /** 移除待发送附件：同步删除刚上传的 tmp 副本 */
  async function removeAttachment(attachment: SessionAttachment): Promise<void> {
    attachments.value = attachments.value.filter((item) => item.path !== attachment.path)
    try {
      await chatApi.deleteFile(getUuid(), getVisitorId(), attachment.path)
    } catch {
      // 删除失败不阻塞交互，tmp 文件由工作区生命周期管理
    }
  }

  /** 清空待发送附件（不删除工作区文件） */
  function clearAttachments(): void {
    attachments.value = []
  }

  return { attachments, uploading, addFiles, removeAttachment, clearAttachments }
}
