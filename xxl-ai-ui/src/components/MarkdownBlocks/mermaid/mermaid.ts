/**
 * mermaid - Mermaid 图表渲染工具
 *
 * 按亮/暗主题调用 Mermaid 渲染 SVG，并通过 DOMPurify 净化输出后再交给组件展示；
 * 具体图表类型由 Mermaid 自行按需异步加载，插件主链路不感知。
 *
 * @author codingboy 2026-12-28
 */
import DOMPurify from 'dompurify'

/** Mermaid 实例类型（延迟加载，避免未使用图表时提前加载体积） */
type MermaidInstance = (typeof import('mermaid'))['default']

/** Mermaid 加载缓存：多个图表共用同一实例 */
let mermaidPromise: Promise<MermaidInstance> | null = null

/** 渲染序号：保证同页面多次渲染使用不同 SVG id，避免样式作用域冲突 */
let renderSeq = 0

/* 图表字体：与对话区正文保持一致，避免中英文混排字体差异 */
const MERMAID_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'

/* 异步加载 Mermaid 模块并缓存实例 */
function loadMermaid(): Promise<MermaidInstance> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((module) => module.default)
  }
  return mermaidPromise
}

/* 生成容错候选源码：原文优先，失败时再尝试去除围栏与常见异常字符 */
function buildCandidates(source: string): string[] {
  const original = source.trim()
  const normalized = original
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u3000/g, ' ')
    .replace(/\u00A0/g, ' ')
  const fencePattern = /^\s*```[^\n]*$/
  const lines = normalized.split('\n')
  const withoutFence = lines
    .filter((line, index) => {
      const isEdge = index === 0 || index === lines.length - 1
      return !(isEdge && fencePattern.test(line))
    })
    .join('\n')
    .trim()
  const candidates = [original]
  for (const candidate of [normalized.trim(), withoutFence]) {
    if (candidate && !candidates.includes(candidate)) {
      candidates.push(candidate)
    }
  }
  return candidates
}

/**
 * 渲染 Mermaid 源码为净化后的 SVG 字符串；解析失败时自动尝试清理后的候选源码
 * @param source Mermaid 源码
 * @param dark 是否暗色主题
 * @returns 净化后的 SVG 字符串
 */
export async function renderMermaidSvg(source: string, dark: boolean): Promise<string> {
  const mermaid = await loadMermaid()
  const candidates = buildCandidates(source)
  let lastError: unknown
  for (const candidate of candidates) {
    const id = `md-mermaid-${++renderSeq}`
    try {
      const { svg } = await mermaid.render(id, candidate, {
        config: {
          theme: dark ? 'classic-dark' : 'classic',
          securityLevel: 'strict',
          fontFamily: MERMAID_FONT_FAMILY
        }
      })
      /* Mermaid 严格模式已禁用交互脚本，这里再做一次 SVG 净化作为兜底 */
      const clean = DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        ADD_ATTR: ['style']
      })
      if (clean) {
        return clean
      }
      lastError = new Error('Mermaid rendered empty SVG')
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Mermaid render failed')
}
