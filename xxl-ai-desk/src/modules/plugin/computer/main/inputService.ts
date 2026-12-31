/*
 * 电脑操控 - 桌面输入模拟：按平台延迟加载 libnut 原生模块、键鼠动作、按键解析与剪贴板粘贴。
 *   - 原生模块按需动态加载，失败返回可读错误不阻断启动；直接使用平台包，避免引入图像处理等无关依赖；
 *   - 坐标动作前等待光标稳定，动作后把光标还原到用户原位置（用户中途移动鼠标则尊重用户位置，避免抢占鼠标）；
 *   - 纯 ASCII 短文本走键盘事件，长文本 / 非 ASCII / 换行走剪贴板粘贴并恢复原剪贴板全部格式；
 *   - drag 插值移动并 finally 释放按键。
 *
 * @author xuxueli 2027-01-01
 */

import { clipboard } from 'electron'
import type {
  ComputerModifier,
  ComputerMouseButton,
  ComputerScrollDirection
} from '../shared'

/* libnut 模块类型（三个平台包导出面一致，延迟加载避免启动期加载原生模块） */
type LibnutModule = typeof import('@nut-tree-fork/libnut-darwin')

/* 已加载的 libnut 实例 */
let libnutPromise: Promise<LibnutModule | null> | null = null

/* 键盘事件间隔（毫秒）：保证输入顺序稳定，同时避免过长等待 */
const KEYBOARD_DELAY_MS = 2

/* 鼠标移动到目标后等待悬停 / 命中状态稳定再点击或按下（毫秒） */
const CURSOR_SETTLE_MS = 25

/* 动作完成后判定「光标仍在目标位置」的容差（像素）：超出视为用户已移动鼠标 */
const CURSOR_RESTORE_TOLERANCE = 2

/* 纯 ASCII 文本走剪贴板粘贴的长度阈值：长文本粘贴更快且不丢字符 */
const KEYBOARD_TYPE_MAX_LENGTH = 200

/* 按钮枚举映射 */
const BUTTON_NAMES: Record<ComputerMouseButton, string> = {
  left: 'left',
  right: 'right',
  middle: 'middle'
}

/* 修饰键 → libnut 键名 */
const MODIFIER_NAMES: Record<ComputerModifier, string> = {
  control: 'control',
  shift: 'shift',
  alt: 'alt',
  meta: 'meta'
}

/* 单键名 → libnut 键名（键名与 nut-js KeyLookupMap 保持一致） */
const KEY_NAMES: Record<string, string> = {
  enter: 'enter',
  return: 'enter',
  esc: 'escape',
  escape: 'escape',
  tab: 'tab',
  space: 'space',
  backspace: 'backspace',
  delete: 'delete',
  del: 'delete',
  insert: 'insert',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  capslock: 'caps_lock',
  minus: '-',
  equal: '=',
  comma: ',',
  period: '.',
  slash: '/',
  backslash: '\\',
  semicolon: ';',
  quote: "'",
  grave: '`',
  '[': '[',
  ']': ']',
  '\\': '\\',
  ';': ';',
  "'": "'",
  ',': ',',
  '.': '.',
  '/': '/',
  '-': '-',
  '=': '=',
  '`': '`'
}

/* 按平台加载对应原生包（仅目标平台包会在安装包中保留） */
async function importPlatformLibnut(): Promise<LibnutModule | null> {
  if (process.platform === 'darwin') {
    return (await import('@nut-tree-fork/libnut-darwin')) as LibnutModule
  }
  if (process.platform === 'win32') {
    return (await import('@nut-tree-fork/libnut-win32')) as LibnutModule
  }
  if (process.platform === 'linux') {
    return (await import('@nut-tree-fork/libnut-linux')) as LibnutModule
  }
  return null
}

/* 延迟加载 libnut；失败时返回 null 并清理缓存以便重试 */
async function loadLibnut(): Promise<LibnutModule | null> {
  if (!libnutPromise) {
    libnutPromise = importPlatformLibnut()
      .then((module) => {
        const libnut = (
          (module as { default?: LibnutModule } | null)?.default ?? module
        ) as LibnutModule | null
        if (!libnut) {
          return null
        }
        /* 关闭原生附加延时，输入节奏由动作自身控制 */
        libnut.setMouseDelay(0)
        libnut.setKeyboardDelay(KEYBOARD_DELAY_MS)
        return libnut
      })
      .catch(() => null)
  }
  const libnut = await libnutPromise
  if (!libnut) {
    libnutPromise = null
  }
  return libnut
}

/* 可中断等待 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* 读取当前光标位置（失败返回 null，不阻断主流程） */
function safeCursorPoint(libnut: LibnutModule): { x: number; y: number } | null {
  try {
    return libnut.getMousePos()
  } catch {
    return null
  }
}

/* 动作后还原用户光标：仅当光标仍在动作目标处（用户未接管）才还原 */
function restoreCursor(
  libnut: LibnutModule,
  origin: { x: number; y: number } | null,
  expected: { x: number; y: number }
): void {
  if (!origin) {
    return
  }
  const current = safeCursorPoint(libnut)
  if (!current) {
    return
  }
  const movedByUser =
    Math.abs(current.x - expected.x) > CURSOR_RESTORE_TOLERANCE ||
    Math.abs(current.y - expected.y) > CURSOR_RESTORE_TOLERANCE
  if (movedByUser) {
    return
  }
  if (
    Math.abs(current.x - origin.x) <= CURSOR_RESTORE_TOLERANCE &&
    Math.abs(current.y - origin.y) <= CURSOR_RESTORE_TOLERANCE
  ) {
    return
  }
  try {
    libnut.moveMouse(origin.x, origin.y)
  } catch {
    /* 还原失败不覆盖动作结果 */
  }
}

/* 单键名校验并转为 libnut 键名；无法识别返回 null */
function resolveKeyName(raw: string): string | null {
  const token = raw.trim().toLowerCase()
  if (!token) {
    return null
  }
  if (KEY_NAMES[token] !== undefined) {
    return KEY_NAMES[token]
  }
  if (/^[a-z]$/.test(token)) {
    return token
  }
  if (/^[0-9]$/.test(token)) {
    return token
  }
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(token)) {
    return token
  }
  return null
}

/* 组合键判定修饰键 */
function isModifierToken(token: string): boolean {
  return [
    'ctrl',
    'control',
    'shift',
    'alt',
    'option',
    'opt',
    'meta',
    'cmd',
    'command',
    'super',
    'win'
  ].includes(token)
}

/* 解析组合键：返回修饰键列表（按下顺序）与主键 token */
function parseChord(chord: string): { modifiers: ComputerModifier[]; key: string } | null {
  const parts = chord
    .split('+')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  if (parts.length === 0) {
    return null
  }
  const modifiers: ComputerModifier[] = []
  let key = ''
  for (const part of parts) {
    if (isModifierToken(part)) {
      const modifier: ComputerModifier =
        part === 'ctrl' || part === 'control'
          ? 'control'
          : part === 'shift'
            ? 'shift'
            : part === 'alt' || part === 'option' || part === 'opt'
              ? 'alt'
              : 'meta'
      if (!modifiers.includes(modifier)) {
        modifiers.push(modifier)
      }
    } else {
      key = part
    }
  }
  return key ? { modifiers, key } : null
}

/* 纯 ASCII 可打印文本可直接走键盘事件 */
function isSimpleAscii(text: string): boolean {
  return /^[\x20-\x7E]*$/.test(text)
}

/* 按下修饰键列表 */
function pressModifiers(libnut: LibnutModule, modifiers: ComputerModifier[]): void {
  for (const item of modifiers) {
    libnut.keyToggle(MODIFIER_NAMES[item], 'down')
  }
}

/* 逆序释放修饰键列表 */
function releaseModifiers(libnut: LibnutModule, modifiers: ComputerModifier[]): void {
  for (const item of [...modifiers].reverse()) {
    libnut.keyToggle(MODIFIER_NAMES[item], 'up')
  }
}

/* 通过剪贴板粘贴文本并恢复原剪贴板，兼容中文 / 表情 / 换行并避免破坏输入法 */
async function pasteText(libnut: LibnutModule, text: string): Promise<void> {
  /* 读取原剪贴板全部格式并原样恢复；读取失败时至少不阻断粘贴 */
  let backup: Electron.ClipboardItem[] = []
  try {
    backup = await clipboard.read()
  } catch {
    backup = []
  }
  await clipboard.writeText(text)
  const modifier = process.platform === 'darwin' ? 'meta' : 'control'
  try {
    await sleep(30)
    libnut.keyToggle('v', 'down', [modifier])
    libnut.keyToggle('v', 'up', [modifier])
    await sleep(160)
  } finally {
    try {
      if (backup.length > 0) {
        await clipboard.write(backup)
      } else {
        clipboard.clear()
      }
    } catch {
      /* 恢复失败不覆盖原始错误，也不向模型暴露剪贴板内容 */
    }
  }
}

/* 预热原生输入模块：可用返回 true，缺依赖返回 false */
export async function ensureInputEngine(): Promise<boolean> {
  return (await loadLibnut()) !== null
}

/* 读取全局光标位置；原生模块不可用返回 null */
export async function getCursorPosition(): Promise<{ x: number; y: number } | null> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return null
  }
  return libnut.getMousePos()
}

/* 移动光标到全局坐标（显式 move 动作：保留光标在目标位置） */
export async function moveMouse(x: number, y: number): Promise<boolean> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return false
  }
  libnut.moveMouse(x, y)
  return true
}

/* 点击全局坐标：支持按键、次数与修饰键；完成后还原用户光标 */
export async function clickMouse(
  x: number,
  y: number,
  button: ComputerMouseButton,
  count: number,
  modifiers: ComputerModifier[]
): Promise<boolean> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return false
  }
  const origin = safeCursorPoint(libnut)
  const target = { x, y }
  const buttonName = BUTTON_NAMES[button] ?? 'left'
  try {
    libnut.moveMouse(x, y)
    await sleep(CURSOR_SETTLE_MS)
    pressModifiers(libnut, modifiers)
    try {
      if (count === 2) {
        libnut.mouseClick(buttonName, true)
      } else if (count === 3) {
        libnut.mouseClick(buttonName, true)
        await sleep(60)
        libnut.mouseClick(buttonName)
      } else {
        libnut.mouseClick(buttonName)
      }
    } finally {
      releaseModifiers(libnut, modifiers)
    }
  } finally {
    restoreCursor(libnut, origin, target)
  }
  return true
}

/* 按住左键从起点拖拽到终点；完成后还原用户光标 */
export async function dragMouse(
  from: { x: number; y: number },
  to: { x: number; y: number },
  durationMs: number
): Promise<boolean> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return false
  }
  const origin = safeCursorPoint(libnut)
  const lastPoint = { x: from.x, y: from.y }
  const steps = Math.max(2, Math.min(30, Math.round(durationMs / 20)))
  try {
    libnut.moveMouse(from.x, from.y)
    await sleep(CURSOR_SETTLE_MS)
    libnut.mouseToggle('down', 'left')
    try {
      for (let index = 1; index <= steps; index += 1) {
        const ratio = index / steps
        lastPoint.x = Math.round(from.x + (to.x - from.x) * ratio)
        lastPoint.y = Math.round(from.y + (to.y - from.y) * ratio)
        libnut.moveMouse(lastPoint.x, lastPoint.y)
        await sleep(durationMs / steps)
      }
    } finally {
      libnut.mouseToggle('up', 'left')
    }
  } finally {
    restoreCursor(libnut, origin, lastPoint)
  }
  return true
}

/* 滚动鼠标：可选先移动到指定全局坐标，完成后还原用户光标 */
export async function scrollMouse(
  direction: ComputerScrollDirection,
  amount: number,
  point?: { x: number; y: number }
): Promise<boolean> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return false
  }
  const origin = point ? safeCursorPoint(libnut) : null
  try {
    if (point) {
      libnut.moveMouse(point.x, point.y)
      await sleep(CURSOR_SETTLE_MS)
    }
    if (direction === 'up') {
      libnut.scrollMouse(0, amount)
    } else if (direction === 'down') {
      libnut.scrollMouse(0, -amount)
    } else if (direction === 'left') {
      libnut.scrollMouse(-amount, 0)
    } else {
      libnut.scrollMouse(amount, 0)
    }
  } finally {
    if (point) {
      restoreCursor(libnut, origin, point)
    }
  }
  return true
}

/* 输入文本：纯 ASCII 短文本走键盘事件，长文本 / 非 ASCII / 换行走剪贴板粘贴 */
export async function typeText(text: string): Promise<boolean> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return false
  }
  if (isSimpleAscii(text) && text.length <= KEYBOARD_TYPE_MAX_LENGTH) {
    /* 分段输入，每段间让出事件循环，避免长时间阻塞主进程 */
    const chunkSize = 80
    for (let offset = 0; offset < text.length; offset += chunkSize) {
      libnut.typeString(text.slice(offset, offset + chunkSize))
      await sleep(1)
    }
  } else {
    await pasteText(libnut, text)
  }
  return true
}

/* 按键或组合键：返回执行结果分类 */
export async function pressKeyChord(
  keys: string
): Promise<'ok' | 'invalid' | 'unsupported' | 'unavailable'> {
  const libnut = await loadLibnut()
  if (!libnut) {
    return 'unavailable'
  }
  const chord = parseChord(keys)
  if (!chord) {
    return 'invalid'
  }
  const mainKey = resolveKeyName(chord.key)
  if (mainKey === null) {
    return 'unsupported'
  }
  const modifierNames = chord.modifiers.map((item) => MODIFIER_NAMES[item])
  libnut.keyToggle(mainKey, 'down', modifierNames)
  libnut.keyToggle(mainKey, 'up', modifierNames)
  return 'ok'
}
