/*
 * Computer Use 跨进程契约：屏幕截图、显示器信息与桌面输入动作。
 *   - Worker 工具只校验参数并组装动作，主进程执行屏幕捕获与原生输入模拟；
 *   - 所有坐标绑定一次具体截图（screenshotId），截图被刷新后旧坐标失效，强制「观察 → 单动作 → 再观察」；
 *   - 坐标空间为截图返回图片的像素空间，由主进程按显示器逻辑尺寸等比换算。
 *
 * @author xuxueli 2026-12-31
 */

/* 键鼠修饰键：与浏览器工具保持一致命名 */
export type ComputerModifier = 'control' | 'shift' | 'alt' | 'meta'

/* 鼠标按键 */
export type ComputerMouseButton = 'left' | 'right' | 'middle'

/* 滚动方向 */
export type ComputerScrollDirection = 'up' | 'down' | 'left' | 'right'

/* 显示器信息：index 为工具与模型使用的 1 起始编号 */
export interface ComputerDisplayInfo {
  /* 显示器编号（1 起始，主屏为 1） */
  index: number
  /* 系统显示器标识 */
  id: string
  /* 显示器名称（系统可提供时） */
  name: string
  /* 逻辑原点与尺寸（DIP，相对虚拟桌面） */
  x: number
  y: number
  width: number
  height: number
  /* 缩放倍率 */
  scaleFactor: number
  /* 是否主显示器 */
  primary: boolean
}

/* 桌面动作请求 */
export type ComputerAction =
  | { type: 'displays' } /* 枚举显示器 */
  | { type: 'screenshot'; display?: number } /* 截取指定显示器（默认主屏），生成新的 screenshotId */
  | { type: 'cursor'; display?: number } /* 读取光标位置（当前显示器的截图坐标空间） */
  | { type: 'move'; screenshotId: string; x: number; y: number } /* 移动光标 */
  | {
      type: 'click'
      screenshotId: string
      x: number
      y: number
      button?: ComputerMouseButton
      count?: number
      modifiers?: ComputerModifier[]
    } /* 点击（支持左 / 右 / 中键、单击 / 双击 / 三击与修饰键） */
  | {
      type: 'drag'
      screenshotId: string
      fromX: number
      fromY: number
      toX: number
      toY: number
      durationMs?: number
    } /* 按住左键拖拽 */
  | {
      type: 'scroll'
      screenshotId?: string
      x?: number
      y?: number
      direction: ComputerScrollDirection
      amount: number
    } /* 滚动（amount 为步数；带 x/y 时必须绑定 screenshotId） */
  | { type: 'type'; text: string } /* 输入文本（非 ASCII 走剪贴板粘贴并恢复） */
  | { type: 'key'; keys: string } /* 按键或组合键（如 ctrl+shift+t） */
  | { type: 'wait'; durationMs: number } /* 批量步骤内等待 */
  | { type: 'batch'; steps: ComputerAction[] } /* 一次观察内顺序执行多步，坐标动作共用同一 screenshot_id 并在结束后统一失效 */

/* 桌面动作结果：ok=false 时 error 为可读原因 */
export interface ComputerResult {
  ok: boolean
  error?: string
  /* 动作摘要（成功时） */
  summary?: string
  /* 显示器列表（displays 动作返回） */
  displays?: ComputerDisplayInfo[]
  /* 本次动作目标显示器 */
  display?: ComputerDisplayInfo
  /* 截图绑定的观察标识（screenshot 返回） */
  screenshotId?: string
  /* 光标位置（目标显示器截图坐标） */
  cursor?: { x: number; y: number }
  /* 截图（data:image/jpeg;base64,...，极端情况回退 data:image/png;base64,...） */
  image?: string
  /* 截图实际像素尺寸（模型坐标空间） */
  imageWidth?: number
  imageHeight?: number
}

/* 操作状态浮层渲染层状态：活跃会话集合与急停快捷键展示文本 */
export interface ComputerOverlayState {
  /* 正在执行桌面操控的会话 id 列表 */
  sessions: number[]
  /* 急停快捷键展示文本（未注册成功时为空串） */
  shortcut: string
}

/* 截图最长边上限（像素）：对齐主流多模态模型图像限制，先缩放再由模型观察 */
export const COMPUTER_SCREENSHOT_MAX_EDGE = 1568

/* 批量动作上限：一次调用内最多顺序执行的动作数 */
export const COMPUTER_BATCH_MAX_STEPS = 5
