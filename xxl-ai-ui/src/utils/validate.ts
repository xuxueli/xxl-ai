/**
 * 通用校验工具模块（validate.ts）
 *
 * 职责：
 *   - 提供一组纯函数式的 URL/类型校验工具，供表单验证、路由守卫、
 *     菜单渲染等场景复用。
 *   - 所有函数均无副作用，输入确定时输出确定（纯函数）。
 *
 * 典型用法：
 *   import { isExternal } from '@/utils/validate'
 *   if (isExternal(url)) { window.open(url) }
 */

/**
 * 判断 URL 是否使用 http 或 https 协议
 *
 * @param url 待检测的 URL 字符串
 * @returns 包含 http:// 或 https:// 时返回 true
 */
export function isHttp(url: string): boolean {
  if (!url) return false
  return url.indexOf('http://') !== -1 || url.indexOf('https://') !== -1
}

/**
 * 判断路径是否为外链（http/https/mailto/tel 协议）
 *    - 通常用于路由守卫或菜单渲染时区分内部路由与外部链接。
 *
 * @param path 待检测的路径字符串
 * @returns 为外链时返回 true
 */
export function isExternal(path: string): boolean {
  return /^(https?:|mailto:|tel:)/.test(path)
}

/**
 * 判断值是否为数组类型
 *
 * @param arg 待检测的值
 * @returns 为数组时返回 true
 */
export function isArray(arg: unknown): boolean {
  return Array.isArray(arg)
}
