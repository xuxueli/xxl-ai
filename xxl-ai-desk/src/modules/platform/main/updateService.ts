/*
 * 客户端升级服务（引导式）：检测 GitHub Releases 最新版本并引导用户前往下载。
 *   - 走 Releases Atom 源与安装包列表页，避开 api.github.com 匿名 60 次/小时限流（HTTP 403）；
 *   - 仅取「非预发布且包含 Desk 安装包资源」的 release，避免与云版发布混淆（二者共用统一 tag）；
 *   - 网络经 Electron net（自动走系统代理），异常交由调用方决定是否提示；
 *   - 引导到下载 / release 页面，不在应用内静默下载执行。
 */

import { app, net, shell } from 'electron'
import type { UpdateInfo } from '@modules/platform/shared'

/* 发布仓库与非 API 地址（公开访问，不受 api.github.com 限流） */
const REPO = 'xuxueli/xxl-ai'
const REPO_URL = `https://github.com/${REPO}`
const RELEASES_FEED = `${REPO_URL}/releases.atom`

/* Atom 源中的单条 release（仅取所需字段） */
interface FeedRelease {
  tag: string
  releaseUrl: string
  notes: string
  publishedAt: string
}

/* 安装包结构（仅取所需字段） */
interface GithubAsset {
  name: string
  browser_download_url: string
}

/* 请求文本（Electron net，走系统代理），非 2xx 即抛错 */
function getText(url: string, accept: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = net.request({ url, method: 'GET' })
    request.setHeader('User-Agent', 'XXL-AI-Desk')
    request.setHeader('Accept', accept)
    const chunks: Buffer[] = []
    request.on('response', (response) => {
      response.on('data', (chunk) => {
        chunks.push(Buffer.from(chunk))
      })
      /* 响应流中途也可能触发网络错误（如连接被重置），必须显式监听避免成为未捕获异常 */
      response.on('error', reject)
      response.on('end', () => {
        const status = response.statusCode ?? 0
        if (status < 200 || status >= 300) {
          reject(new Error(`HTTP ${status}`))
          return
        }
        resolve(Buffer.concat(chunks).toString('utf8'))
      })
    })
    request.on('error', reject)
    request.end()
  })
}

/* 解码常见 HTML 实体与数字实体 */
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

/* 取标签属性值（按出现顺序解析） */
function attrOf(tag: string, name: string): string {
  const matched = tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))
  return matched ? decodeEntities(matched[1]) : ''
}

/* Atom 渲染正文（HTML 实体转义）转为纯文本 */
function feedContentToText(raw: string): string {
  return decodeEntities(raw)
    .replace(/<\/(p|div|li|h[1-6]|pre|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* 解析 Releases Atom 源 */
async function fetchFeed(): Promise<FeedRelease[]> {
  const xml = await getText(RELEASES_FEED, 'application/atom+xml, application/xml;q=0.9, */*;q=0.8')
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []
  const releases: FeedRelease[] = []
  for (const entry of entries) {
    const linkTag = entry.match(/<link\b[^>]*>/i)?.[0] ?? ''
    const releaseUrl = attrOf(linkTag, 'href')
    const tag = releaseUrl.split('/releases/tag/')[1]
    if (!tag) {
      continue
    }
    const content = entry.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ?? ''
    const publishedAt = entry.match(/<updated>([^<]+)<\/updated>/i)?.[1]?.trim() ?? ''
    releases.push({
      tag: decodeURIComponent(tag),
      releaseUrl,
      notes: feedContentToText(content),
      publishedAt
    })
  }
  return releases
}

/* 判断是否为预发布（tag 页面带 Pre-release 标签） */
async function isPrerelease(release: FeedRelease): Promise<boolean> {
  const html = await getText(release.releaseUrl, 'text/html')
  return /class="Label[^"]*"[^>]*>\s*Pre-release\s*</i.test(html)
}

/* 解析安装包列表页（expanded_assets）中的下载资源 */
async function fetchAssets(tag: string): Promise<GithubAsset[]> {
  const html = await getText(
    `${REPO_URL}/releases/expanded_assets/${encodeURIComponent(tag)}`,
    'text/html'
  )
  const assets: GithubAsset[] = []
  const seen = new Set<string>()
  const matched = html.matchAll(/href="([^"]*\/releases\/download\/[^"]+)"/gi)
  for (const match of matched) {
    const path = decodeEntities(match[1])
    const name = decodeURIComponent(path.split('/').pop() ?? '')
    if (!name || seen.has(name)) {
      continue
    }
    seen.add(name)
    assets.push({ name, browser_download_url: path.startsWith('http') ? path : `${REPO_URL}${path}` })
  }
  return assets
}

/* 解析版本号为数字数组（去掉 v 前缀与预发布后缀） */
function parseVersion(version: string): number[] {
  const core = version.replace(/^v/i, '').split('-')[0]
  return core.split('.').map((part) => Number.parseInt(part, 10) || 0)
}

/* 判断 latest 是否高于 current（按主次修订号比较） */
function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  for (let i = 0; i < Math.max(a.length, b.length, 3); i += 1) {
    const left = a[i] ?? 0
    const right = b[i] ?? 0
    if (left > right) {
      return true
    }
    if (left < right) {
      return false
    }
  }
  return false
}

/* Desk 安装包资源后缀（用于判定该 release 是否包含桌面端产物） */
const DESK_ASSET = /\.(dmg|zip|exe|AppImage|deb)$/i

/* 是否包含 Desk 安装包资源 */
function hasDeskAsset(assets: GithubAsset[]): boolean {
  return assets.some((asset) => DESK_ASSET.test(asset.name))
}

/* 按当前平台与架构匹配下载直链（找不到返回空串，退化为 release 页面） */
function pickDownloadUrl(assets: GithubAsset[]): string {
  const patterns =
    process.platform === 'darwin'
      ? [/\.dmg$/i, /\.zip$/i]
      : process.platform === 'win32'
        ? [/\.exe$/i]
        : [/\.AppImage$/i, /\.deb$/i]
  for (const pattern of patterns) {
    const matched = assets.filter((asset) => pattern.test(asset.name))
    if (matched.length > 0) {
      /* 优先匹配当前架构（arm64 / x64）产物 */
      const arch = process.arch.toLowerCase()
      const archMatched = matched.find((asset) => asset.name.toLowerCase().includes(arch))
      return (archMatched ?? matched[0]).browser_download_url
    }
  }
  return ''
}

/* 组装「无更新」结果 */
function noUpdate(currentVersion: string): UpdateInfo {
  return {
    hasUpdate: false,
    currentVersion,
    latestVersion: currentVersion,
    releaseUrl: '',
    downloadUrl: '',
    notes: '',
    publishedAt: ''
  }
}

/* 检测最新版本：取最新的「稳定 + 含 Desk 资源 + 高于当前版本」的 release */
export async function checkForUpdate(): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  const releases = await fetchFeed()
  for (const release of releases) {
    if (!isNewer(release.tag, currentVersion)) {
      continue
    }
    const assets = await fetchAssets(release.tag)
    /* 不含 Desk 安装包视为云版同名发布，跳过 */
    if (!hasDeskAsset(assets)) {
      continue
    }
    /* 预发布版本不作为升级目标 */
    if (await isPrerelease(release)) {
      continue
    }
    return {
      hasUpdate: true,
      currentVersion,
      latestVersion: release.tag.replace(/^v/i, ''),
      releaseUrl: release.releaseUrl,
      downloadUrl: pickDownloadUrl(assets),
      notes: release.notes,
      publishedAt: release.publishedAt
    }
  }
  return noUpdate(currentVersion)
}

/* 用系统浏览器打开下载 / release 页面（仅允许 GitHub 域名，避免被滥用） */
export async function openDownload(url: string): Promise<void> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return
  }
  if (parsed.protocol !== 'https:' || !/(^|\.)github(usercontent)?\.com$/i.test(parsed.hostname)) {
    return
  }
  await shell.openExternal(url)
}
