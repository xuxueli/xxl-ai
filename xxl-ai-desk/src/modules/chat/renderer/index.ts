/*
 * chat 模块对外公共 API：供布局域与会话观测面板复用，
 * 模块内部页面/组件仍通过相对路径引用，避免外部直接依赖内部文件。
 * @author xuxueli 2026-10-25
 */

export { useChatStore } from './store'
export { useChatUiStore } from './store/ui'
export { STATUS_LABEL_KEYS } from './utils/sessionLabels'
export { default as ChatSearchAction } from '@modules/chat/renderer/components/ChatSearchAction.vue'
export { default as ChatSidebarPanel } from '@modules/chat/renderer/components/ChatSidebarPanel.vue'
export { default as ChatCommandPalette } from '@modules/chat/renderer/components/CommandPalette.vue'
export { useCommandPalette } from '@modules/chat/renderer/composables/useCommandPalette'
export { stepDetail, stepIcon, stepTitle } from './config/stepView'
export { buildMessageSteps } from './utils/turnSteps'
