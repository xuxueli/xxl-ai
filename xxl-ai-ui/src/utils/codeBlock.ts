/**
 * codeBlock - Markdown 代码块交互
 *
 * v-html 渲染出的按钮无法绑定 Vue 事件，统一用事件委托处理复制 / 换行 / 展开；
 * 流式刷新会重建 DOM，故复制反馈、展开态与换行态按代码原文登记后回填。
 *
 * @author xuxueli 2026-12-06
 */
import { t } from '@/i18n'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'

/* 复制反馈持续时间（毫秒） */
const COPY_FEEDBACK_MS = 1500

/* 复制反馈登记：代码原文 → 反馈截止时间戳（DOM 重建后据此恢复按钮态） */
const copyFeedback = new Map<string, number>()
/* 已展开的代码块（按代码原文登记，流式重渲染后恢复展开态） */
const expandedCodes = new Set<string>()
/* 已开启自动换行的代码块（同上） */
const wrappedCodes = new Set<string>()

/* 取按钮所在代码块的纯文本 */
function codeOf(button: HTMLElement): string {
  return button.closest('.code-block')?.querySelector('code')?.textContent ?? ''
}

/* 修改复制按钮文案 */
function setCopyLabel(button: HTMLElement, text: string): void {
  const label = button.querySelector('.code-copy-text')
  if (label) {
    label.textContent = text
  }
}

/* 应用「已复制」反馈（按钮仍在文档中才更新） */
function applyCopied(button: HTMLElement): void {
  setCopyLabel(button, t('business.chat.copySuccess'))
  button.classList.add('copied')
}

/* 到期后还原按钮文案与样式（DOM 已被替换时跳过） */
function scheduleCopyRevert(button: HTMLElement, code: string, expiry: number): void {
  window.setTimeout(() => {
    const latest = copyFeedback.get(code)
    /* 期间再次复制会顺延，仅当到达最新截止时间才还原 */
    if (latest === undefined || latest > Date.now()) {
      return
    }
    copyFeedback.delete(code)
    if (!button.isConnected) {
      return
    }
    button.classList.remove('copied')
    setCopyLabel(button, t('common.copy'))
  }, Math.max(0, expiry - Date.now()))
}

/* 复制代码块内容并给出按钮内反馈 */
async function copyCode(button: HTMLElement): Promise<void> {
  const code = codeOf(button)
  if (!code) {
    return
  }
  const ok = await copyText(code)
  if (!ok) {
    modal.msgError(t('business.chat.copyFailed'))
    return
  }
  applyCopied(button)
  /* 登记反馈截止时间，供流式重渲染后恢复 */
  const expiry = Date.now() + COPY_FEEDBACK_MS
  copyFeedback.set(code, expiry)
  scheduleCopyRevert(button, code, expiry)
}

/* 切换长代码块的展开/收起 */
function toggleExpand(button: HTMLElement): void {
  const block = button.closest('.code-block')
  if (!block) {
    return
  }
  const code = codeOf(button)
  const expanded = block.classList.toggle('is-expanded')
  button.setAttribute('aria-expanded', String(expanded))
  button.textContent = expanded ? t('business.chat.collapse') : t('business.chat.expand')
  if (!code) {
    return
  }
  if (expanded) {
    expandedCodes.add(code)
  } else {
    expandedCodes.delete(code)
  }
}

/* 切换代码块自动换行：长单行内容不再需要横向拖动 */
function toggleWrap(button: HTMLElement): void {
  const block = button.closest('.code-block')
  if (!block) {
    return
  }
  const code = codeOf(button)
  const wrapped = block.classList.toggle('is-wrapped')
  button.setAttribute('aria-pressed', String(wrapped))
  button.textContent = wrapped ? t('business.chat.noWrap') : t('business.chat.wrap')
  if (!code) {
    return
  }
  if (wrapped) {
    wrappedCodes.add(code)
  } else {
    wrappedCodes.delete(code)
  }
}

/**
 * 代码块点击委托：命中复制 / 换行 / 展开按钮时执行并返回 true，交由调用方跳过后继处理
 * @param event 容器内的鼠标点击事件
 * @returns 是否已消费本次点击
 */
export function onCodeBlockClick(event: MouseEvent): boolean {
  const target = event.target
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const copyButton = target.closest<HTMLElement>('.code-copy')
  if (copyButton) {
    void copyCode(copyButton)
    return true
  }
  const expandButton = target.closest<HTMLElement>('.code-expand')
  if (expandButton) {
    toggleExpand(expandButton)
    return true
  }
  const wrapButton = target.closest<HTMLElement>('.code-wrap')
  if (wrapButton) {
    toggleWrap(wrapButton)
    return true
  }
  return false
}

/**
 * 渲染更新后恢复代码块态：复制反馈仍在有效期内则重新标记按钮，展开 / 换行按登记回填
 * @param root Markdown 渲染容器
 */
export function restoreCodeBlockState(root: HTMLElement): void {
  const now = Date.now()
  /* 清理已过期的登记，避免长期占用内存 */
  copyFeedback.forEach((expiry, code) => {
    if (expiry <= now) {
      copyFeedback.delete(code)
    }
  })
  root.querySelectorAll<HTMLElement>('.code-block').forEach((block) => {
    const code = block.querySelector('code')?.textContent ?? ''
    if (!code) {
      return
    }
    if (expandedCodes.has(code)) {
      block.classList.add('is-expanded')
      const button = block.querySelector<HTMLElement>('.code-expand')
      if (button) {
        button.setAttribute('aria-expanded', 'true')
        button.textContent = t('business.chat.collapse')
      }
    }
    if (wrappedCodes.has(code)) {
      block.classList.add('is-wrapped')
      const button = block.querySelector<HTMLElement>('.code-wrap')
      if (button) {
        button.setAttribute('aria-pressed', 'true')
        button.textContent = t('business.chat.noWrap')
      }
    }
    const copyButton = block.querySelector<HTMLElement>('.code-copy')
    const expiry = copyFeedback.get(code)
    if (copyButton && expiry !== undefined) {
      applyCopied(copyButton)
      /* 重渲染后补一次到期还原 */
      scheduleCopyRevert(copyButton, code, expiry)
    }
  })
}
