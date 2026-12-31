/*
* 渲染进程入口：注册 Pinia/路由/i18n/Element Plus 与全局图标后挂载应用
* */
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import {
  Aim,
  AlarmClock,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CaretRight,
  ChatDotRound,
  ChatLineRound,
  ChatLineSquare,
  Check,
  CircleCheck,
  CircleCheckFilled,
  CircleClose,
  CircleCloseFilled,
  Clock,
  Close,
  Coin,
  Collection,
  Connection,
  CopyDocument,
  Cpu,
  Delete,
  Document,
  DocumentAdd,
  DocumentCopy,
  Download,
  Edit,
  EditPen,
  Expand,
  Finished,
  Fold,
  Folder,
  FolderAdd,
  FolderOpened,
  Grid,
  HomeFilled,
  InfoFilled,
  Link,
  Loading,
  MagicStick,
  Message,
  Minus,
  Monitor,
  MoreFilled,
  Mute,
  Notebook,
  Operation,
  Paperclip,
  Plus,
  Pointer,
  Promotion,
  QuestionFilled,
  Rank,
  Reading,
  Refresh,
  RefreshRight,
  Search,
  SetUp,
  ShoppingCartFull,
  ShoppingTrolley,
  Setting,
  Suitcase,
  Timer,
  Tools,
  TopRight,
  Unlock,
  Upload,
  UploadFilled,
  User,
  UserFilled,
  VideoPause,
  View,
  WarningFilled,
  ZoomIn
} from '@element-plus/icons-vue'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import 'katex/dist/katex.min.css'
import App from '@renderer/App.vue'
import router from '@renderer/shell/router'
import '@renderer/shell/appSettings'
import { api } from '@modules/common/renderer/api'
import { i18n } from '@renderer/shell/i18n'
import '@modules/common/renderer/styles/index.scss'

/* 渲染进程入口 */
const app = createApp(App)

/* 按需注册图标（避免全量引入整套图标，减小打包体积） */
const icons = {
  Aim,
  AlarmClock,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CaretRight,
  ChatDotRound,
  ChatLineRound,
  ChatLineSquare,
  Check,
  CircleCheck,
  CircleCheckFilled,
  CircleClose,
  CircleCloseFilled,
  Clock,
  Close,
  Coin,
  Collection,
  Connection,
  CopyDocument,
  Cpu,
  Delete,
  Document,
  DocumentAdd,
  DocumentCopy,
  Download,
  Edit,
  EditPen,
  Expand,
  Finished,
  Fold,
  Folder,
  FolderAdd,
  FolderOpened,
  Grid,
  HomeFilled,
  InfoFilled,
  Link,
  Loading,
  MagicStick,
  Message,
  Minus,
  Monitor,
  MoreFilled,
  Mute,
  Notebook,
  Operation,
  Paperclip,
  Plus,
  Pointer,
  Promotion,
  QuestionFilled,
  Rank,
  Reading,
  Refresh,
  RefreshRight,
  Search,
  SetUp,
  ShoppingCartFull,
  ShoppingTrolley,
  Setting,
  Suitcase,
  Timer,
  Tools,
  TopRight,
  Unlock,
  Upload,
  UploadFilled,
  User,
  UserFilled,
  VideoPause,
  View,
  WarningFilled,
  ZoomIn
}
for (const [name, component] of Object.entries(icons)) {
  app.component(name, component)
}

/* 装配全局插件：状态管理、路由、国际化与 Element Plus 组件库 */
app.use(createPinia())
app.use(router)
app.use(i18n)
app.use(ElementPlus)

/* 异常对象 → 可读文本（保留堆栈） */
function formatError(error: unknown): string {
  return error instanceof Error ? error.stack || error.message : String(error)
}

/* 全局异常上报：Vue 渲染异常与未处理 Promise 统一写入主进程运行日志 */
app.config.errorHandler = (error, _instance, info) => {
  api.app.logError(`[vue] ${info}: ${formatError(error)}`)
}
window.addEventListener('unhandledrejection', (event) => {
  api.app.logError(`[promise] ${formatError(event.reason)}`)
})

app.mount('#app')
