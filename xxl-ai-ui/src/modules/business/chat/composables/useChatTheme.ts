/**
 * 公开对话页主题：与管理端主题完全隔离
 *   - 独立存储键 xxl-ai-agent-theme，不读写管理端布局配置与深浅模式偏好
 *   - 主题色由公开页自己的 `public-chat-theme` 令牌提供，不受管理端影响
 *   - 令牌挂到 body，teleport 到 body 的抽屉 / 弹层也能继承公开页主题
 *   - 离开页面时移除公开页类并还原管理端主题，避免公开页设置污染后台
 *
 * @author xuxueli 2026-12-06
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import { useSettingsStore } from '@/store'
import { applyThemeMode } from '@/utils/theme'

/** 公开对话页主题存储键（与管理端 boot-layout-setting 隔离） */
const CHAT_THEME_KEY = 'xxl-ai-agent-theme'

/** 主题模式：深色 / 浅色 */
type ChatThemeMode = 'light' | 'dark'

/**
 * 读取本地保存的主题模式，非法值回退浅色
 */
function loadChatThemeMode(): ChatThemeMode {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_THEME_KEY) || '{}') as { mode?: string }
    return raw.mode === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

/**
 * 公开对话页主题：页面初始化即应用，页面内仅可切换深色/浅色
 */
export function useChatTheme() {
  const settingsStore = useSettingsStore()
  const mode = ref<ChatThemeMode>(loadChatThemeMode())

  /** 是否深色模式 */
  const dark = computed(() => mode.value === 'dark')

  /** 应用主题到根节点：公开页令牌类 + 深色 class */
  function apply() {
    document.body.classList.add('public-chat-theme')
    document.body.classList.toggle('public-chat-theme-dark', mode.value === 'dark')
    applyThemeMode(mode.value === 'dark')
  }

  /** 切换深色/浅色并持久化 */
  function toggleMode() {
    mode.value = mode.value === 'dark' ? 'light' : 'dark'
    localStorage.setItem(CHAT_THEME_KEY, JSON.stringify({ mode: mode.value }))
    apply()
  }

  // 页面初始化即应用：避免依赖管理端初始化，减少主题闪烁
  apply()

  // 离开公开页：先移除公开页令牌类，再还原管理端主题（管理端深浅模式与主题色）
  onBeforeUnmount(() => {
    document.body.classList.remove('public-chat-theme', 'public-chat-theme-dark')
    settingsStore.applyTheme()
  })

  return { dark, toggleMode }
}
