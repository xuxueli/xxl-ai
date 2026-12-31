/*
 * 内嵌浏览器契约：Agent 工具与右侧浏览器面板之间的动作请求 / 结果。
 *   - 主进程把动作请求转发渲染层，由当前标签页 webview 执行并回传结构化结果；
 *   - 结果统一以 ok/error 表达，避免跨进程异常丢失。
 */

/* 读取网页正文的默认 / 最大字符数（工具与渲染层共用） */
export const BROWSER_READ_DEFAULT_CHARS = 50000
export const BROWSER_READ_MAX_CHARS = 80000

/* 键盘 / 鼠标修饰键 */
export type BrowserModifier = 'control' | 'shift' | 'alt' | 'meta'

/* 导航等待阶段：提交即返回 / DOM 就绪返回 / 完整加载后返回 */
export type BrowserWaitUntil = 'commit' | 'domcontentloaded' | 'load'

/* 元素或视口坐标目标（ref 优先，其次 selector，最后 x/y 像素） */
export interface BrowserTarget {
  /* snapshot 返回的元素引用 */
  ref?: string
  /* CSS 选择器 */
  selector?: string
  /* 视口横坐标（像素，相对内容区左上角） */
  x?: number
  /* 视口纵坐标（像素，相对内容区左上角） */
  y?: number
}

/* 表单字段定位与目标值 */
export interface BrowserFillField {
  /* snapshot 返回的元素引用（与 selector 二选一） */
  ref?: string
  /* CSS 选择器（与 ref 二选一，ref 优先） */
  selector?: string
  /* 输入值（文本 / select 选项 / contenteditable 内容） */
  value?: string
  /* 复选框 / 单选框目标状态 */
  checked?: boolean
}

/* 浏览器动作：导航、读取、快照、悬停、点击、填写、键盘、拖拽、滚动、上传、等待、截图、诊断、标签页与历史导航 */
export type BrowserAction =
  | {
      type: 'navigate'
      url: string
      newTab?: boolean
      timeoutMs?: number
      waitUntil?: BrowserWaitUntil
      observe?: boolean
    } /* 打开网页 */
  | { type: 'read'; selector?: string; maxChars?: number } /* 读取正文 */
  | {
      type: 'snapshot'
      maxNodes?: number
      text?: string
      role?: string
      selector?: string
    } /* 交互元素快照（带 text / role / selector 时仅返回匹配项或子树） */
  | { type: 'move'; ref?: string; selector?: string; x?: number; y?: number; observe?: boolean } /* 悬停元素或视口坐标（不点击） */
  | {
      type: 'click'
      ref?: string
      selector?: string
      x?: number
      y?: number
      button?: 'left' | 'right'
      clickCount?: number
      modifiers?: BrowserModifier[]
      observe?: boolean
    } /* 点击元素或视口坐标 */
  | { type: 'fill'; fields: BrowserFillField[]; submit?: boolean; observe?: boolean } /* 填写表单 */
  | {
      type: 'type'
      text: string
      ref?: string
      selector?: string
      delayMs?: number
      clear?: boolean
      observe?: boolean
    } /* 逐字符输入文本 */
  | {
      type: 'press'
      key: string
      ref?: string
      selector?: string
      modifiers?: BrowserModifier[]
      observe?: boolean
    } /* 按键（支持修饰键） */
  | { type: 'drag'; from: BrowserTarget; to: BrowserTarget; observe?: boolean } /* 拖拽元素或坐标 */
  | { type: 'scroll'; direction?: 'up' | 'down' | 'top' | 'bottom'; amount?: number; ref?: string; selector?: string; observe?: boolean } /* 滚动页面或滚动到元素 */
  | { type: 'upload'; ref?: string; selector?: string; files: string[]; observe?: boolean } /* 向文件输入框上传本地文件 */
  | { type: 'dialog'; action: 'list' | 'accept' | 'dismiss'; promptText?: string } /* 原生对话框：查看记录或设置下一次应答 */
  | { type: 'wait'; selector?: string; text?: string; url?: string; timeoutMs?: number } /* 等待条件 */
  | { type: 'screenshot' } /* 页面截图 */
  | { type: 'diagnostics' } /* 控制台与加载诊断 */
  | { type: 'tabs'; operation: 'list' | 'select' | 'close'; tabId?: string } /* 标签页管理 */
  | { type: 'history'; action: 'back' | 'forward' | 'reload' } /* 历史导航 */

/* 快照中的可交互元素 */
export interface BrowserSnapshotNode {
  /* 元素引用（后续 click / fill 使用） */
  ref: string
  /* 语义角色（button / link / textbox / checkbox 等） */
  role: string
  /* 可访问名称或可见文本 */
  name: string
  /* 元素标签名（小写，供跨文档 ref 重定位校验） */
  tag?: string
  /* 当前值（输入框 / 下拉框） */
  value?: string
  /* 是否禁用 */
  disabled?: boolean
  /* 是否选中（复选 / 单选） */
  checked?: boolean
  /* 链接地址（仅链接） */
  href?: string
  /* 语义树缩进层级（0 为顶层） */
  depth?: number
  /* 元素状态：expanded / selected / required / readonly / invalid / focused 等 */
  states?: string[]
  /* 是否与当前视口相交 */
  inViewport?: boolean
  /* 是否位于视口外（滚动后可见） */
  offscreen?: boolean
  /* 是否被其它元素遮挡 */
  covered?: boolean
}

/* 动作执行后内联的页面状态（当前快照 + 相对上次的变化集） */
export interface BrowserPageState {
  /* 快照版本 ID */
  snapshotId: string
  /* 页面标题 */
  title: string
  /* 页面地址 */
  url: string
  /* 是否仍在加载 */
  loading: boolean
  /* 当前快照节点（含上下文行，上下文行 ref 为空串） */
  nodes: BrowserSnapshotNode[]
  /* 可交互元素总数 */
  totalNodes: number
  /* 相对上次快照新增的元素 ref */
  addedRefs: string[]
  /* 相对上次快照发生变化的元素 ref */
  changedRefs: string[]
  /* 相对上次快照消失的元素 ref */
  removedRefs: string[]
}

/* 动作耗时明细（毫秒，用于性能基线与回归） */
export interface BrowserActionTimings {
  /* 动作主体耗时（含定位、输入、等待） */
  actionMs: number
  /* 动作后等待页面稳定耗时 */
  settleMs: number
  /* 内联页面状态采集耗时 */
  observeMs: number
}

/* 原生对话框记录 */
export interface BrowserDialogEntry {
  /* 对话框类型 */
  type: 'alert' | 'confirm' | 'prompt'
  /* 提示文本 */
  message: string
  /* 应答结果 */
  response: 'accept' | 'dismiss'
  /* prompt 返回值（仅 prompt） */
  value?: string
  /* 发生时间戳（毫秒） */
  at: number
}

/* 控制台诊断条目 */
export interface BrowserConsoleEntry {
  /* 级别 */
  level: 'warning' | 'error'
  /* 消息文本 */
  message: string
  /* 来源地址 */
  source?: string
  /* 行号 */
  line?: number
}

/* 标签页信息 */
export interface BrowserTabInfo {
  /* 标签页 ID */
  id: string
  /* 标题 */
  title: string
  /* 当前地址 */
  url: string
  /* 是否为当前激活标签页 */
  active: boolean
}

/* 文件上传结果（渲染层 → 主进程 CDP 设置 file input） */
export interface BrowserUploadResult {
  /* 是否成功 */
  ok: boolean
  /* 失败原因 */
  error?: string
}

/* 打开标签页请求（主 → 渲染）：sessionId 为空表示页面内 window.open，由当前会话兜底 */
export interface BrowserOpenTabRequest {
  /* 所属会话 ID */
  sessionId: string
  /* 目标地址 */
  url: string
  /* 是否强制新建标签页 */
  newTab: boolean
}

/* 页面动作请求（主 → 渲染）：由对应会话的浏览器执行并回传结果 */
export interface BrowserActionRequest {
  /* 请求 ID（结果回传时配对） */
  requestId: string
  /* 所属会话 ID */
  sessionId: string
  /* 页面动作 */
  action: BrowserAction
}

/* 会话终止通知（主 → 渲染）：取消该会话挂起的页面动作 */
export interface BrowserActionCancelRequest {
  /* 所属会话 ID */
  sessionId: string
}

/* 面板快捷键按键信息（主进程拦截后转发渲染层；Esc 不含修饰键） */
export interface BrowserKeyInput {
  /* 主键（小写） */
  key: string
  /* macOS ⌘ / Windows 与 Linux 的 Win 键 */
  meta: boolean
  /* Ctrl */
  control: boolean
  /* Alt / Option */
  alt: boolean
  /* Shift */
  shift: boolean
}

/* 浏览器动作结果（按动作类型填充对应字段） */
export interface BrowserActionResult {
  /* 是否成功 */
  ok: boolean
  /* 失败原因（ok=false 时） */
  error?: string
  /* 页面标题 */
  title?: string
  /* 当前地址 */
  url?: string
  /* 正文（read） */
  text?: string
  /* 正文是否被截断（read / snapshot 摘要） */
  truncated?: boolean
  /* 交互元素（snapshot） */
  nodes?: BrowserSnapshotNode[]
  /* 交互元素总数（snapshot，可能大于返回条数） */
  totalNodes?: number
  /* 等待条件是否命中（wait） */
  matched?: boolean
  /* 实际等待毫秒数（wait） */
  waitedMs?: number
  /* 截图 data URL（screenshot） */
  screenshot?: string
  /* 截图宽度（screenshot） */
  screenshotWidth?: number
  /* 截图高度（screenshot） */
  screenshotHeight?: number
  /* 控制台消息（diagnostics） */
  console?: BrowserConsoleEntry[]
  /* 加载失败记录（diagnostics） */
  failedLoads?: string[]
  /* 标签页列表（tabs） */
  tabs?: BrowserTabInfo[]
  /* 当前激活标签页 ID（tabs） */
  activeTabId?: string
  /* 已填写字段数（fill） */
  filled?: number
  /* 已输入字符数（type） */
  typed?: number
  /* 已上传文件数（upload） */
  uploaded?: number
  /* 原生对话框记录（dialog） */
  dialogs?: BrowserDialogEntry[]
  /* 未找到的字段定位（fill） */
  missing?: string[]
  /* 动作摘要（click / fill / history） */
  summary?: string
  /* 页面是否仍在加载（navigate） */
  loading?: boolean
  /* 动作后内联页面状态（写动作默认返回） */
  pageState?: BrowserPageState
  /* 动作耗时明细 */
  timings?: BrowserActionTimings
}
