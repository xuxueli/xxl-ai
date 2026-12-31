/*
 * 电脑操控 - 桌面输入模拟：nut-js 延迟加载、键鼠动作、按键解析与剪贴板粘贴。
 *   - 原生模块按需动态加载，失败返回可读错误不阻断启动；
 *   - 文本输入对纯 ASCII 走键盘事件，含非 ASCII / 换行时走剪贴板粘贴并恢复原剪贴板全部格式；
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

/* nut-js 模块类型（延迟加载，避免启动期加载原生模块） */
type NutModule = typeof import('@nut-tree-fork/nut-js')

/* 已加载的 nut-js 实例 */
let nutPromise: Promise<NutModule> | null = null

/* 按钮枚举映射 */
const BUTTON_KEYS: Record<ComputerMouseButton, 'LEFT' | 'RIGHT' | 'MIDDLE'> = {
  left: 'LEFT',
  right: 'RIGHT',
  middle: 'MIDDLE'
}

/* 延迟加载 nut-js；失败时返回 null 并清理缓存以便重试 */
async function loadNut(): Promise<NutModule | null> {
  if (!nutPromise) {
    nutPromise = import('@nut-tree-fork/nut-js').then((module) => {
      const nut = ((module as { default?: NutModule }).default ?? module) as NutModule
      /* 关闭额外延时，拖拽与输入节奏由动作自身控制 */
      nut.mouse.config.autoDelayMs = 0
      nut.keyboard.config.autoDelayMs = 4
      return nut
    })
  }
  try {
    return await nutPromise
  } catch {
    nutPromise = null
    return null
  }
}

/* 可中断等待 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* 修饰键映射：meta 在 macOS 对应 Command（Super），其余平台对应 Win 键 */
function modifierKey(nut: NutModule, modifier: ComputerModifier) {
  const { Key } = nut
  switch (modifier) {
    case 'control':
      return Key.LeftControl
    case 'shift':
      return Key.LeftShift
    case 'alt':
      return Key.LeftAlt
    case 'meta':
      return Key.LeftSuper
  }
}

/* 单键名 → nut Key；无法识别返回 null */
function resolveKey(nut: NutModule, raw: string) {
  const { Key } = nut
  const token = raw.trim().toLowerCase()
  const named: Record<string, number> = {
    enter: Key.Enter,
    return: Key.Enter,
    esc: Key.Escape,
    escape: Key.Escape,
    tab: Key.Tab,
    space: Key.Space,
    backspace: Key.Backspace,
    delete: Key.Delete,
    del: Key.Delete,
    insert: Key.Insert,
    home: Key.Home,
    end: Key.End,
    pageup: Key.PageUp,
    pagedown: Key.PageDown,
    up: Key.Up,
    down: Key.Down,
    left: Key.Left,
    right: Key.Right,
    capslock: Key.CapsLock,
    minus: Key.Minus,
    equal: Key.Equal,
    comma: Key.Comma,
    period: Key.Period,
    slash: Key.Slash,
    backslash: Key.Backslash,
    semicolon: Key.Semicolon,
    quote: Key.Quote,
    grave: Key.Grave,
    '[': Key.LeftBracket,
    ']': Key.RightBracket,
    '\\': Key.Backslash,
    ';': Key.Semicolon,
    "'": Key.Quote,
    ',': Key.Comma,
    '.': Key.Period,
    '/': Key.Slash,
    '-': Key.Minus,
    '=': Key.Equal,
    '`': Key.Grave
  }
  if (named[token] !== undefined) {
    return named[token]
  }
  if (/^[a-z]$/.test(token)) {
    return (Key as unknown as Record<string, number>)[token.toUpperCase()]
  }
  if (/^[0-9]$/.test(token)) {
    return (Key as unknown as Record<string, number>)[`Num${token}`]
  }
  const fn = /^f([1-9]|1[0-9]|2[0-4])$/.exec(token)
  if (fn) {
    return (Key as unknown as Record<string, number>)[`F${fn[1]}`]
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

/* 纯 ASCII 可打印文本可直接走键盘事件；含非 ASCII / 换行等走剪贴板粘贴 */
function isSimpleAscii(text: string): boolean {
  return /^[\x20-\x7E]*$/.test(text)
}

/* 通过剪贴板粘贴文本并恢复原剪贴板，兼容中文 / 表情 / 换行并避免破坏输入法 */
async function pasteText(nut: NutModule, text: string): Promise<void> {
  /* 读取原剪贴板全部格式并原样恢复；读取失败时至少不阻断粘贴 */
  let backup: Electron.ClipboardItem[] = []
  try {
    backup = await clipboard.read()
  } catch {
    backup = []
  }
  await clipboard.writeText(text)
  const modifier = process.platform === 'darwin' ? nut.Key.LeftSuper : nut.Key.LeftControl
  try {
    await sleep(40)
    await nut.keyboard.pressKey(modifier, nut.Key.V)
    await nut.keyboard.releaseKey(modifier, nut.Key.V)
    await sleep(180)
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
  return (await loadNut()) !== null
}

/* 读取全局光标位置；原生模块不可用返回 null */
export async function getCursorPosition(): Promise<{ x: number; y: number } | null> {
  const nut = await loadNut()
  if (!nut) {
    return null
  }
  return nut.mouse.getPosition()
}

/* 移动光标到全局坐标 */
export async function moveMouse(x: number, y: number): Promise<boolean> {
  const nut = await loadNut()
  if (!nut) {
    return false
  }
  await nut.mouse.setPosition(new nut.Point(x, y))
  return true
}

/* 点击全局坐标：支持按键、次数与修饰键 */
export async function clickMouse(
  x: number,
  y: number,
  button: ComputerMouseButton,
  count: number,
  modifiers: ComputerModifier[]
): Promise<boolean> {
  const nut = await loadNut()
  if (!nut) {
    return false
  }
  const { mouse, keyboard, Button } = nut
  const buttonName = BUTTON_KEYS[button] ?? 'LEFT'
  const targetButton = Button[buttonName]
  const modKeys = modifiers.map((item) => modifierKey(nut, item))
  await mouse.setPosition(new nut.Point(x, y))
  if (modKeys.length > 0) {
    await keyboard.pressKey(...modKeys)
  }
  try {
    if (count === 2) {
      await mouse.doubleClick(targetButton)
    } else if (count === 3) {
      await mouse.doubleClick(targetButton)
      await sleep(60)
      await mouse.click(targetButton)
    } else {
      await mouse.click(targetButton)
    }
  } finally {
    if (modKeys.length > 0) {
      await keyboard.releaseKey(...[...modKeys].reverse())
    }
  }
  return true
}

/* 按住左键从起点拖拽到终点 */
export async function dragMouse(
  from: { x: number; y: number },
  to: { x: number; y: number },
  durationMs: number
): Promise<boolean> {
  const nut = await loadNut()
  if (!nut) {
    return false
  }
  const { mouse, Button, Point } = nut
  const steps = Math.max(2, Math.min(30, Math.round(durationMs / 20)))
  await mouse.setPosition(new Point(from.x, from.y))
  await mouse.pressButton(Button.LEFT)
  try {
    for (let index = 1; index <= steps; index += 1) {
      const ratio = index / steps
      await mouse.setPosition(
        new Point(
          Math.round(from.x + (to.x - from.x) * ratio),
          Math.round(from.y + (to.y - from.y) * ratio)
        )
      )
      await sleep(durationMs / steps)
    }
  } finally {
    await mouse.releaseButton(Button.LEFT)
  }
  return true
}

/* 滚动鼠标：可选先移动到指定全局坐标 */
export async function scrollMouse(
  direction: ComputerScrollDirection,
  amount: number,
  point?: { x: number; y: number }
): Promise<boolean> {
  const nut = await loadNut()
  if (!nut) {
    return false
  }
  const { mouse, Point } = nut
  if (point) {
    await mouse.setPosition(new Point(point.x, point.y))
  }
  if (direction === 'up') {
    await mouse.scrollUp(amount)
  } else if (direction === 'down') {
    await mouse.scrollDown(amount)
  } else if (direction === 'left') {
    await mouse.scrollLeft(amount)
  } else {
    await mouse.scrollRight(amount)
  }
  return true
}

/* 输入文本：纯 ASCII 分段键入，非 ASCII / 换行走剪贴板粘贴 */
export async function typeText(text: string): Promise<boolean> {
  const nut = await loadNut()
  if (!nut) {
    return false
  }
  if (isSimpleAscii(text)) {
    /* 长文本分段输入，每段间让出事件循环，避免阻塞主进程 */
    const chunkSize = 400
    for (let offset = 0; offset < text.length; offset += chunkSize) {
      await nut.keyboard.type(text.slice(offset, offset + chunkSize))
      await sleep(1)
    }
  } else {
    await pasteText(nut, text)
  }
  return true
}

/* 按键或组合键：返回执行结果分类 */
export async function pressKeyChord(
  keys: string
): Promise<'ok' | 'invalid' | 'unsupported' | 'unavailable'> {
  const nut = await loadNut()
  if (!nut) {
    return 'unavailable'
  }
  const chord = parseChord(keys)
  if (!chord) {
    return 'invalid'
  }
  const mainKey = resolveKey(nut, chord.key)
  if (mainKey === null) {
    return 'unsupported'
  }
  const modKeys = chord.modifiers.map((item) => modifierKey(nut, item))
  await nut.keyboard.pressKey(...modKeys, mainKey)
  await nut.keyboard.releaseKey(...[...modKeys, mainKey].reverse())
  return 'ok'
}
