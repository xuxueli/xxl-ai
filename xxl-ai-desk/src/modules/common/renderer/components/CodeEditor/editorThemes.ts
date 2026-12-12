/*
 * 文件编辑器主题：编辑器背景、行号、选区与语法 token 配色。
 *   - auto：跟随应用浅色 / 深色外观，分别使用 Cadmium Light / Dark；
 *   - 其它为固定配色，选择后不再随外观切换。
 *
 * @author xuxueli 2026-11-07
 */

import { STORAGE_KEYS } from '@modules/common/renderer/config/storageKeys'

/* 编辑器主题本地存储键：文件工具与笔记共用 */
export const EDITOR_THEME_STORAGE_KEY = STORAGE_KEYS.editorTheme

/* 主题标识（设置项与下拉菜单共用） */
export const EDITOR_THEME_IDS = [
  'auto',
  'cadmium-light',
  'graphite-light',
  'ulysses-light',
  'dark',
  'one-dark',
  'material-dark'
] as const

export type EditorThemeId = (typeof EDITOR_THEME_IDS)[number]

/* 主题下拉项 */
export interface EditorThemeOption {
  id: EditorThemeId
  labelKey: string
}

export const EDITOR_THEMES: EditorThemeOption[] = [
  { id: 'auto', labelKey: 'editorTheme.auto' },
  { id: 'cadmium-light', labelKey: 'editorTheme.cadmiumLight' },
  { id: 'graphite-light', labelKey: 'editorTheme.graphiteLight' },
  { id: 'ulysses-light', labelKey: 'editorTheme.ulyssesLight' },
  { id: 'dark', labelKey: 'editorTheme.dark' },
  { id: 'one-dark', labelKey: 'editorTheme.oneDark' },
  { id: 'material-dark', labelKey: 'editorTheme.materialDark' }
]

/* 语法与表面配色 */
export interface EditorThemePalette {
  background: string
  text: string
  cursor: string
  gutterBg: string
  gutterText: string
  activeGutterText: string
  border: string
  activeLine: string
  activeGutter: string
  selection: string
  selectionMatch: string
  searchMatch: string
  searchMatchActive: string
  operator: string
  controlKeyword: string
  modifier: string
  punctuation: string
  bracket: string
  keyword: string
  atom: string
  comment: string
  docComment: string
  string: string
  regexp: string
  number: string
  constant: string
  type: string
  function: string
  functionDefinition: string
  className: string
  namespace: string
  tag: string
  attribute: string
  property: string
  variable: string
  label: string
  meta: string
  processingInstruction: string
  link: string
  url: string
  /* 标题：各主题单独取强调色，不能一律沿用链接色 */
  heading: string
  heading1: string
  heading2: string
  heading3: string
  heading4: string
  heading5: string
  heading6: string
  list: string
  monospace: string
  codeBg: string
  codeBlockBg: string
  contentSeparator: string
  quote: string
  quoteBorder: string
  /* 粗体 / 斜体：颜色来自主题，字重 / 字形由高亮规则统一处理 */
  strong: string
  emphasis: string
  invalid: string
}

/*
 * 固定主题：只用于编辑器，不影响应用外壳。
 *   - Cadmium / Material / Graphite / Ulysses / One Dark / Dark：还原 MarkText 内置主题配色。
 * 仅在本文件内联色值，不引入外部依赖。
 * 注意：CodeMirror 的选区画在 .cm-selectionLayer（z-index: -1，位于正文背景之下），
 * 当前行高亮必须使用半透明色，否则不透明底色会把同一行的选区整块盖住（双击选词时最明显）。
 */
const PALETTES: Record<Exclude<EditorThemeId, 'auto'>, EditorThemePalette> = {
  'cadmium-light': {
    background: '#ffffff',
    text: '#4d4d4d',
    cursor: '#4d4d4d',
    gutterBg: '#f2f2f2',
    gutterText: '#b3b3b3',
    activeGutterText: '#333333',
    border: '#e5e5e5',
    activeLine: '#21b56f0f',
    activeGutter: '#e6e6e6',
    selection: '#0000001a',
    selectionMatch: '#21b56f33',
    searchMatch: '#21b56f26',
    searchMatchActive: '#21b56f66',
    operator: '#9a6e3a',
    controlKeyword: '#0077aa',
    modifier: '#0077aa',
    punctuation: '#999999',
    bracket: '#999999',
    keyword: '#0077aa',
    atom: '#990055',
    comment: '#708090',
    docComment: '#708090',
    string: '#669900',
    regexp: '#ee9900',
    number: '#990055',
    constant: '#990055',
    type: '#dd4a68',
    function: '#dd4a68',
    functionDefinition: '#dd4a68',
    className: '#dd4a68',
    namespace: '#4d4d4d',
    tag: '#990055',
    attribute: '#669900',
    property: '#990055',
    variable: '#ee9900',
    label: '#dd4a68',
    meta: '#708090',
    processingInstruction: '#999999',
    link: '#21b56f',
    url: '#21b56f',
    heading: '#333333',
    heading1: '#333333',
    heading2: '#333333',
    heading3: '#333333',
    heading4: '#333333',
    heading5: '#333333',
    heading6: '#333333',
    list: '#4d4d4d',
    monospace: '#4d4d4d',
    codeBg: '#d8d8d869',
    codeBlockBg: 'rgba(0, 0, 0, 0.03)',
    contentSeparator: '#e6e6e6',
    quote: '#808080',
    quoteBorder: '#21b56f',
    strong: '#4d4d4d',
    emphasis: '#4d4d4d',
    invalid: '#ff6969'
  },
  'material-dark': {
    background: '#34393f',
    text: 'rgba(171, 178, 191, 0.8)',
    cursor: '#abb2bf',
    gutterBg: '#272d34',
    gutterText: '#7f8790',
    activeGutterText: '#abb2bf',
    border: '#4f585e',
    activeLine: '#f4823714',
    activeGutter: '#3f454c',
    selection: '#ffffff33',
    selectionMatch: '#f4823733',
    searchMatch: '#f4823740',
    searchMatchActive: '#f48237aa',
    operator: '#e67e65',
    controlKeyword: '#66d9ef',
    modifier: '#ae81ff',
    punctuation: '#f8f8f2',
    bracket: '#f8f8f2',
    keyword: '#66d9ef',
    atom: '#f92672',
    comment: '#708090',
    docComment: '#708090',
    string: '#a6e22e',
    regexp: '#fd971f',
    number: '#ae81ff',
    constant: '#ae81ff',
    type: '#e6db74',
    function: '#e6db74',
    functionDefinition: '#e6db74',
    className: '#e6db74',
    namespace: '#f8f8f2',
    tag: '#f92672',
    attribute: '#a6e22e',
    property: '#f92672',
    variable: '#fd971f',
    label: '#e6db74',
    meta: '#708090',
    processingInstruction: '#f8f8f2',
    link: '#61afef',
    url: '#61afef',
    heading: '#f48237',
    heading1: '#f48237',
    heading2: '#56b6c2',
    heading3: '#c678dd',
    heading4: '#98c379',
    heading5: '#e5c07b',
    heading6: '#61afef',
    list: 'rgba(171, 178, 191, 0.8)',
    monospace: '#f8f8f2',
    codeBg: '#d8d8d869',
    codeBlockBg: '#3f454c',
    contentSeparator: 'rgba(171, 178, 191, 0.3)',
    quote: 'rgba(171, 178, 191, 0.7)',
    quoteBorder: '#f48237',
    strong: '#abb2bf',
    emphasis: '#c678dd',
    invalid: '#ff6969'
  },
  'graphite-light': {
    background: '#f7f7f7',
    text: 'rgba(43, 48, 50, 0.7)',
    cursor: '#2b3032',
    gutterBg: '#ececec',
    gutterText: '#9a9a9a',
    activeGutterText: '#2b3032',
    border: '#e5e5e5',
    activeLine: '#6886aa14',
    activeGutter: '#e5e5e5',
    selection: '#0000001a',
    selectionMatch: '#6886aa33',
    searchMatch: '#6886aa26',
    searchMatchActive: '#6886aa66',
    operator: '#708090',
    controlKeyword: '#6886aa',
    modifier: '#b8860b',
    punctuation: '#505558',
    bracket: '#505558',
    keyword: '#6886aa',
    atom: '#cd5c5c',
    comment: '#969696',
    docComment: '#969696',
    string: '#5f9ea0',
    regexp: '#cd5c5c',
    number: '#7b68ee',
    constant: '#cd5c5c',
    type: '#b8860b',
    function: '#b8860b',
    functionDefinition: '#b8860b',
    className: '#b8860b',
    namespace: '#505558',
    tag: '#cd5c5c',
    attribute: '#5f9ea0',
    property: '#cd5c5c',
    variable: '#cd5c5c',
    label: '#b8860b',
    meta: '#969696',
    processingInstruction: '#969696',
    link: '#6886aa',
    url: '#5f9ea0',
    heading: '#6886aa',
    heading1: '#6886aa',
    heading2: '#5f9ea0',
    heading3: '#b8860b',
    heading4: '#7b68ee',
    heading5: '#cd5c5c',
    heading6: '#708090',
    list: 'rgba(43, 48, 50, 0.7)',
    monospace: '#505558',
    codeBg: '#d8d8d869',
    codeBlockBg: 'rgba(104, 134, 170, 0.05)',
    contentSeparator: 'rgba(43, 48, 50, 0.1)',
    quote: 'rgba(43, 48, 50, 0.5)',
    quoteBorder: '#6886aa',
    strong: 'rgba(43, 48, 50, 0.8)',
    emphasis: '#5f9ea0',
    invalid: '#ff6969'
  },
  'ulysses-light': {
    background: '#f3f3f3',
    text: 'rgba(101, 101, 101, 0.7)',
    cursor: '#656565',
    gutterBg: '#f5f5f5',
    gutterText: 'rgba(101, 101, 101, 0.4)',
    activeGutterText: '#656565',
    border: '#e5e5e5',
    activeLine: '#0c8bba0f',
    activeGutter: '#e5e5e5',
    selection: '#0000001a',
    selectionMatch: '#0c8bba33',
    searchMatch: '#0c8bba26',
    searchMatchActive: '#0c8bba66',
    operator: '#708090',
    controlKeyword: '#0c8bba',
    modifier: '#d16a3d',
    punctuation: '#656565',
    bracket: '#656565',
    keyword: '#0c8bba',
    atom: '#c75991',
    comment: '#999999',
    docComment: '#999999',
    string: '#1a9f7f',
    regexp: '#c75991',
    number: '#7a70ba',
    constant: '#c75991',
    type: '#d16a3d',
    function: '#d16a3d',
    functionDefinition: '#d16a3d',
    className: '#d16a3d',
    namespace: '#656565',
    tag: '#c75991',
    attribute: '#1a9f7f',
    property: '#c75991',
    variable: '#c75991',
    label: '#d16a3d',
    meta: '#999999',
    processingInstruction: '#999999',
    link: '#0c8bba',
    url: '#708090',
    heading: '#0c8bba',
    heading1: '#0c8bba',
    heading2: '#1a9f7f',
    heading3: '#d16a3d',
    heading4: '#7a70ba',
    heading5: '#c75991',
    heading6: '#708090',
    list: 'rgba(101, 101, 101, 0.7)',
    monospace: '#656565',
    codeBg: '#d8d8d869',
    codeBlockBg: 'rgba(12, 139, 186, 0.05)',
    contentSeparator: 'rgba(101, 101, 101, 0.1)',
    quote: 'rgba(101, 101, 101, 0.5)',
    quoteBorder: '#0c8bba',
    strong: 'rgba(101, 101, 101, 0.8)',
    emphasis: '#1a9f7f',
    invalid: '#ff6969'
  },
  'one-dark': {
    background: '#282c34',
    text: '#9da5b4',
    cursor: '#9da5b4',
    gutterBg: '#24282f',
    gutterText: '#5c6370',
    activeGutterText: '#abb2bf',
    border: '#363839',
    activeLine: '#ffffff10',
    activeGutter: '#3a3f4b',
    selection: '#67769660',
    selectionMatch: '#e2c08d33',
    searchMatch: '#e2c08d26',
    searchMatchActive: '#e2c08d66',
    operator: '#56b6c2',
    controlKeyword: '#c678dd',
    modifier: '#c678dd',
    punctuation: '#abb2bf',
    bracket: '#abb2bf',
    keyword: '#c678dd',
    atom: '#d19a66',
    comment: '#5c6370',
    docComment: '#5c6370',
    string: '#98c379',
    regexp: '#c678dd',
    number: '#d19a66',
    constant: '#d19a66',
    type: '#e5c07b',
    function: '#61afef',
    functionDefinition: '#61afef',
    className: '#e5c07b',
    namespace: '#abb2bf',
    tag: '#e06c75',
    attribute: '#d19a66',
    property: '#d19a66',
    variable: '#c678dd',
    label: '#61afef',
    meta: '#5c6370',
    processingInstruction: '#5c6370',
    link: '#61afef',
    url: '#56b6c2',
    heading: '#e2c08d',
    heading1: '#e06c75',
    heading2: '#61afef',
    heading3: '#98c379',
    heading4: '#56b6c2',
    heading5: '#c678dd',
    heading6: '#e5c07b',
    list: '#9da5b4',
    monospace: '#abb2bf',
    codeBg: '#3a3f4b',
    codeBlockBg: '#3a3f4b',
    contentSeparator: '#4b5362',
    quote: 'rgba(157, 165, 180, 0.6)',
    quoteBorder: '#e2c08d',
    strong: '#e2c08d',
    emphasis: '#c678dd',
    invalid: '#ff6969'
  },
  'dark': {
    background: '#282828',
    text: 'rgba(255, 255, 255, 0.7)',
    cursor: '#ffffff',
    gutterBg: '#232323',
    gutterText: 'rgba(255, 255, 255, 0.4)',
    activeGutterText: 'rgba(255, 255, 255, 0.8)',
    border: '#363839',
    activeLine: '#ffffff0d',
    activeGutter: '#3f3f3f',
    selection: '#66b1ff4d',
    selectionMatch: '#66b1ff33',
    searchMatch: '#66b1ff26',
    searchMatchActive: '#66b1ff66',
    operator: '#e67e65',
    controlKeyword: '#66d9ef',
    modifier: '#ae81ff',
    punctuation: '#f8f8f2',
    bracket: '#f8f8f2',
    keyword: '#66d9ef',
    atom: '#f92672',
    comment: '#708090',
    docComment: '#708090',
    string: '#a6e22e',
    regexp: '#fd971f',
    number: '#ae81ff',
    constant: '#ae81ff',
    type: '#e6db74',
    function: '#e6db74',
    functionDefinition: '#e6db74',
    className: '#e6db74',
    namespace: '#f8f8f2',
    tag: '#f92672',
    attribute: '#a6e22e',
    property: '#f92672',
    variable: '#fd971f',
    label: '#e6db74',
    meta: '#708090',
    processingInstruction: '#708090',
    link: '#409eff',
    url: '#409eff',
    heading: 'rgba(255, 255, 255, 0.8)',
    heading1: 'rgba(255, 255, 255, 0.8)',
    heading2: 'rgba(255, 255, 255, 0.8)',
    heading3: 'rgba(255, 255, 255, 0.8)',
    heading4: 'rgba(255, 255, 255, 0.8)',
    heading5: 'rgba(255, 255, 255, 0.8)',
    heading6: 'rgba(255, 255, 255, 0.8)',
    list: 'rgba(255, 255, 255, 0.7)',
    monospace: '#f8f8f2',
    codeBg: '#424344',
    codeBlockBg: '#424344',
    contentSeparator: 'rgba(255, 255, 255, 0.1)',
    quote: 'rgba(255, 255, 255, 0.5)',
    quoteBorder: '#409eff',
    strong: 'rgba(255, 255, 255, 0.8)',
    emphasis: '#66b1ff',
    invalid: '#409eff'
  }
}

/*
 * auto：跟随应用浅色 / 深色，分别复用 Cadmium Light / Dark 固定色板。
 * 这里用 CSS light-dark() 把两套色板合成一份取值，随 html.dark 自动切换，
 * 编辑器与预览都无需监听外观变化再重建。
 */
function buildAutoPalette(): EditorThemePalette {
  const light = PALETTES['cadmium-light']
  const dark = PALETTES['dark']
  const palette = {} as EditorThemePalette
  for (const key of Object.keys(light) as (keyof EditorThemePalette)[]) {
    const value = `light-dark(${light[key] ?? light.text}, ${dark[key] ?? dark.text})`
    ;(palette as unknown as Record<string, string>)[key] = value
  }
  return palette
}

const AUTO_PALETTE: EditorThemePalette = buildAutoPalette()

/* 取主题配色：非法标识回落 auto */
export function editorPalette(id: string | undefined): EditorThemePalette {
  if (!id || id === 'auto') {
    return AUTO_PALETTE
  }
  return PALETTES[id as Exclude<EditorThemeId, 'auto'>] ?? AUTO_PALETTE
}

/*
 * 编辑器内容区配色变量：编辑器、Markdown 预览与右侧目录共用同一套主题，
 * 不读取应用皮肤的语义色。仅在对应容器上覆盖 --desk-* / --code-*，不影响其它区域。
 */
export function editorThemeVars(id: string | undefined): Record<string, string> {
  const palette = editorPalette(id)
  /* 在编辑器底色上叠一层文字色，得到与主题同色相的浅底 */
  const tint = (color: string, percent: number): string =>
    `color-mix(in srgb, ${color} ${percent}%, ${palette.background})`
  return {
    /* 表面与文本 */
    '--desk-bg': palette.background,
    '--desk-bg-elevated': tint(palette.text, 5),
    '--desk-panel-bg': tint(palette.text, 4),
    '--desk-text': palette.text,
    /* 次级文本取 meta（中性灰）：comment 在部分主题里是彩色，不能复用到界面文字 */
    '--desk-text-secondary': palette.meta,
    '--desk-text-tertiary': palette.gutterText,
    '--desk-border': palette.border,
    '--desk-border-strong': tint(palette.text, 16),
    /* 滚动条：在主题容器内单独给色，避免沿用应用外壳的浅描边导致滑块不可见 */
    '--desk-scrollbar-thumb': tint(palette.text, 22),
    '--desk-scrollbar-thumb-hover': tint(palette.text, 40),
    /* 强调色：链接 / 引用 / 表格等统一取编辑器主题的链接色 */
    '--desk-primary': palette.link,
    '--desk-primary-soft': tint(palette.link, 10),
    /* 标题色：与编辑器内 Markdown 标题保持一致 */
    '--desk-heading': palette.heading,
    '--desk-heading-1': palette.heading1,
    '--desk-heading-2': palette.heading2,
    '--desk-heading-3': palette.heading3,
    '--desk-heading-4': palette.heading4,
    '--desk-heading-5': palette.heading5,
    '--desk-heading-6': palette.heading6,
    /* 强调、引用与分隔线：与编辑器语法高亮同源 */
    '--desk-strong': palette.strong,
    '--desk-em': palette.emphasis,
    '--desk-quote': palette.quote,
    '--desk-quote-border': palette.quoteBorder,
    '--desk-hr': palette.contentSeparator,
    /* 代码块与行内代码：还原 MarkText 的 codeBlockBgColor / codeBgColor */
    '--desk-code-bg': palette.codeBlockBg,
    '--desk-code-text': palette.monospace,
    '--desk-code-border': palette.border,
    '--desk-code-inline-bg': palette.codeBg,
    /* highlight.js 语法色与编辑器语法高亮同源 */
    '--code-red': palette.keyword,
    '--code-purple': palette.function,
    '--code-blue': palette.property,
    '--code-string': palette.string,
    '--code-orange': palette.type,
    '--code-comment': palette.comment,
    '--code-green': palette.tag,
    '--code-yellow': palette.number,
    '--code-subst': palette.text
  }
}

/* 是否为合法主题标识（持久化读取时校验） */
export function isEditorThemeId(value: unknown): value is EditorThemeId {
  return typeof value === 'string' && (EDITOR_THEME_IDS as readonly string[]).includes(value)
}
