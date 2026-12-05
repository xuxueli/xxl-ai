<script setup lang="ts">
/*
 * 代码编辑器（CodeMirror 6）：文件面板与笔记编辑共用。
 *   - 行号 / 当前行高亮 / 括号匹配 / 折叠 / 多选 / 撤销重做；
 *   - 文件内查找替换（⌘/Ctrl+F，由编辑器自己处理）；
 *   - ⌘/Ctrl+S 保存，语言按扩展名懒加载；
 *   - 配色沿用编辑器主题色板，随外观自动切换。
 *
 * @author xuxueli 2026-11-07
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createApp } from 'vue'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  type Panel,
  type ViewUpdate
} from '@codemirror/view'
import {
  defaultKeymap,
  history,
  historyField,
  historyKeymap,
  indentWithTab,
  redo,
  redoDepth,
  undo,
  undoDepth
} from '@codemirror/commands'
import {
  HighlightStyle,
  StreamLanguage,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting
} from '@codemirror/language'
import { highlightSelectionMatches, closeSearchPanel, openSearchPanel, search, searchPanelOpen, searchKeymap } from '@codemirror/search'
import { tags } from '@lezer/highlight'
import { i18n, t } from '@modules/common/renderer/i18n'
import EditorSearchPanel from '@modules/common/renderer/components/CodeEditor/EditorSearchPanel.vue'
import {
  editorPalette,
  type EditorThemeId,
  type EditorThemePalette
} from '@modules/common/renderer/components/CodeEditor/editorThemes'
/* 编辑状态缓存放在独立模块：script setup 顶层会在每个组件实例重建，无法跨卸载保留 */
import {
  readCachedState,
  writeCachedState
} from '@modules/common/renderer/components/CodeEditor/editorStateCache'
import type { EditorSelection } from '@modules/common/renderer/components/CodeEditor/types'

const props = withDefaults(
  defineProps<{
    /* 文件名：用于推断语法高亮语言 */
    fileName: string
    /* 编辑器主题：auto 跟随应用外观，其余为固定配色 */
    theme?: EditorThemeId
    /* 是否自动换行（长文 Markdown 阅读更友好） */
    wrap?: boolean
    /* 编辑状态缓存键：设置后按此键保留编辑历史与滚动位置，跨卸载恢复 */
    historyKey?: string
  }>(),
  { theme: 'auto', wrap: false, historyKey: '' }
)
const value = defineModel<string>({ required: true })
const emit = defineEmits<{
  save: []
  'selection-change': [selection: EditorSelection | null]
  /* 滚动位置：顶部可见行号（1 起）与垂直滚动比例 0~1，供宿主联动预览等区域 */
  scroll: [line: number, ratio: number]
  /* 撤销 / 重做可用态：用于宿主工具栏按钮禁用 */
  'history-change': [canUndo: boolean, canRedo: boolean]
}>()

/* 编辑器挂载点与实例 */
const hostRef = ref<HTMLElement | null>(null)
let view: EditorView | null = null
/* 滚动通知的动画帧句柄：合并高频滚动事件 */
let scrollFrame = 0
/* 语言、主题与换行通过 Compartment 动态替换，避免重建编辑器 */
const languageCompartment = new Compartment()
const themeCompartment = new Compartment()
const wrapCompartment = new Compartment()
/* 语言异步加载序号：快速切换文件时丢弃过期结果 */
let languageToken = 0
/* 撤销 / 重做可用态：仅在变化时向上通知，避免高频重渲染；null 表示尚未同步 */
let lastCanUndo: boolean | null = null
let lastCanRedo: boolean | null = null
/* 本次挂载是否发生过编辑：用于「最近编辑的 10 篇」淘汰顺序，仅浏览不计入 */
let editedSinceMount = false

/* 通知宿主撤销 / 重做是否可用 */
function emitHistoryChange(): void {
  if (!view) {
    return
  }
  const canUndo = undoDepth(view.state) > 0
  const canRedo = redoDepth(view.state) > 0
  if (canUndo === lastCanUndo && canRedo === lastCanRedo) {
    return
  }
  lastCanUndo = canUndo
  lastCanRedo = canRedo
  emit('history-change', canUndo, canRedo)
}

/*
 * 创建编辑器状态：有缓存且缓存文档与当前内容一致时恢复历史与滚动位置；
 * 文档已被外部修改时丢弃缓存，避免撤销回退到旧版本。
 */
function createState(): { state: EditorState; scrollTop: number } {
  const extensions = baseExtensions()
  const cached = props.historyKey ? readCachedState(props.historyKey) : null
  const json = cached?.json as { doc?: unknown } | undefined
  if (json && json.doc === value.value) {
    try {
      return {
        state: EditorState.fromJSON(json, { extensions }, { history: historyField }),
        scrollTop: cached?.scrollTop ?? 0
      }
    } catch {
      /* 缓存结构损坏：回落全新状态 */
    }
  }
  return { state: EditorState.create({ doc: value.value, extensions }), scrollTop: 0 }
}

/* 根据主题配色构建语法高亮 */
function buildHighlightStyle(palette: EditorThemePalette): HighlightStyle {
  return HighlightStyle.define([
    {
      tag: [tags.keyword, tags.definitionKeyword],
      color: palette.keyword
    },
    { tag: [tags.controlKeyword], color: palette.controlKeyword },
    { tag: [tags.modifier], color: palette.modifier, fontStyle: 'italic' },
    { tag: [tags.operator, tags.operatorKeyword], color: palette.operator },
    {
      tag: [tags.punctuation, tags.brace],
      color: palette.punctuation
    },
    {
      tag: [tags.bracket, tags.squareBracket, tags.angleBracket, tags.paren],
      color: palette.bracket
    },
    { tag: [tags.comment, tags.lineComment, tags.blockComment], color: palette.comment, fontStyle: 'italic' },
    { tag: [tags.docComment], color: palette.docComment, fontStyle: 'italic' },
    { tag: [tags.string, tags.special(tags.string)], color: palette.string },
    { tag: [tags.escape], color: palette.string },
    { tag: [tags.regexp], color: palette.regexp },
    { tag: [tags.number, tags.null], color: palette.number },
    { tag: [tags.constant(tags.name), tags.standard(tags.name)], color: palette.constant },
    { tag: [tags.atom, tags.bool, tags.self, tags.special(tags.variableName)], color: palette.atom },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: palette.function },
    {
      tag: [tags.definition(tags.function(tags.variableName))],
      color: palette.functionDefinition
    },
    { tag: [tags.typeName], color: palette.type },
    { tag: [tags.definition(tags.typeName)], color: palette.type, fontWeight: 'bold' },
    { tag: [tags.className], color: palette.className },
    { tag: [tags.namespace], color: palette.namespace },
    { tag: [tags.tagName], color: palette.tag },
    { tag: [tags.attributeName], color: palette.attribute },
    { tag: [tags.propertyName], color: palette.property },
    { tag: [tags.variableName, tags.definition(tags.variableName)], color: palette.variable },
    { tag: [tags.labelName], color: palette.label },
    { tag: [tags.meta], color: palette.meta },
    { tag: [tags.processingInstruction], color: palette.processingInstruction },
    { tag: [tags.link], color: palette.link, textDecoration: 'underline' },
    { tag: [tags.url], color: palette.url, textDecoration: 'underline' },
    /*
     * 标题使用主题的 heading 色：各主题按自身调色板取强调色，
     * 不能一律沿用链接色，否则所有主题的标题都会是同一种颜色。
     * MarkText 主题会为 H1~H6 指定不同颜色，这里按级别分别取色。
     */
    { tag: [tags.heading], color: palette.heading, fontWeight: '600' },
    { tag: [tags.heading1], color: palette.heading1, fontWeight: '600' },
    { tag: [tags.heading2], color: palette.heading2, fontWeight: '600' },
    { tag: [tags.heading3], color: palette.heading3, fontWeight: '600' },
    { tag: [tags.heading4], color: palette.heading4, fontWeight: '600' },
    { tag: [tags.heading5], color: palette.heading5, fontWeight: '600' },
    { tag: [tags.heading6], color: palette.heading6, fontWeight: '600' },
    /*
     * Markdown 列表正文（BulletList/OrderedList）也带 tags.list，
     * 主题若把 list 配成强调色，整块列表文字都会变色，需与列表符号区分开。
     */
    { tag: [tags.list], color: palette.list },
    { tag: [tags.quote], color: palette.quote },
    { tag: [tags.monospace], color: palette.monospace },
    { tag: [tags.contentSeparator], color: palette.contentSeparator },
    { tag: [tags.strong], color: palette.strong, fontWeight: 'bold' },
    { tag: [tags.emphasis], color: palette.emphasis, fontStyle: 'italic' },
    { tag: [tags.strikethrough], color: palette.invalid, textDecoration: 'line-through' },
    { tag: [tags.invalid], color: palette.invalid }
  ])
}

/* 根据主题配色构建编辑器外观：背景、行号、当前行、选区、搜索命中 */
function buildEditorTheme(palette: EditorThemePalette): Extension {
  return EditorView.theme({
    '&': {
      height: '100%',
      backgroundColor: palette.background,
      color: palette.text
    },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': {
      overflow: 'auto',
      fontFamily: "'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace",
      fontSize: 'var(--desk-font-sm)',
      lineHeight: '22px'
    },
    '.cm-content': { padding: '14px 16px 14px 10px', caretColor: palette.cursor },
    '.cm-line': { padding: '0 2px' },
    '.cm-gutters': {
      backgroundColor: palette.gutterBg,
      color: palette.gutterText,
      border: 'none',
      borderRight: `1px solid ${palette.border}`
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 10px',
      minWidth: '30px',
      fontSize: 'var(--desk-font-xs)'
    },
    '.cm-foldGutter .cm-gutterElement': { color: palette.gutterText },
    '.cm-activeLine': { backgroundColor: palette.activeLine },
    '.cm-activeLineGutter': {
      backgroundColor: palette.activeGutter,
      color: palette.activeGutterText,
      fontWeight: '500'
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: palette.cursor,
      borderLeftWidth: '2px'
    },
    /*
     * 选区配色：CodeMirror 基础主题的聚焦选区选择器带完整层级（5 个类），
     * 这里用同等完整的选择器保证优先级不被覆盖；再补一层带 .cm-selectionLayer
     * 的选择器，让编辑器失焦后的选区也沿用主题色，而不是回落到默认灰。
     */
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-focused .cm-selectionBackground, & .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: palette.selection
    },
    '.cm-selectionMatch': { backgroundColor: palette.selectionMatch },
    '.cm-searchMatch': { backgroundColor: palette.searchMatch },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: palette.searchMatchActive },
    '.cm-panels': {
      backgroundColor: 'var(--desk-bg-elevated)',
      color: 'var(--desk-text)',
      borderColor: 'var(--desk-border)'
    },
    /* 查找面板浮在编辑区右上角，不挤压代码内容 */
    '.cm-panels.cm-panels-top': {
      position: 'absolute',
      top: '0',
      left: '0',
      right: '0',
      zIndex: '20',
      backgroundColor: 'transparent',
      border: 'none',
      pointerEvents: 'none'
    },
    '.editor-search-wrap': {
      display: 'flex',
      justifyContent: 'flex-end',
      padding: '10px 12px',
      pointerEvents: 'none'
    },
    '.cm-textfield': {
      backgroundColor: 'var(--desk-surface-content)',
      color: 'var(--desk-text)',
      border: '1px solid var(--desk-border)'
    },
    '.cm-button': {
      backgroundImage: 'none',
      backgroundColor: 'var(--desk-bg-elevated)',
      border: '1px solid var(--desk-border)',
      color: 'var(--desk-text)'
    },
    '.cm-foldPlaceholder': {
      backgroundColor: palette.activeLine,
      border: `1px solid ${palette.border}`,
      color: palette.gutterText
    }
  })
}

/* 主题扩展：语法高亮 + 编辑器外观 */
function themeExtension(id: EditorThemeId): Extension {
  const palette = editorPalette(id)
  return [syntaxHighlighting(buildHighlightStyle(palette)), buildEditorTheme(palette)]
}

/* CodeMirror 搜索面板文案：跟随应用语言 */
function editorPhrases(): Record<string, string> {
  if (i18n.global.locale.value !== 'zh') {
    return {}
  }
  return {
    Find: t('editor.find'),
    Replace: t('editor.replace'),
    next: t('editor.next'),
    previous: t('editor.previous'),
    replace: t('editor.replaceOne'),
    'replace all': t('editor.replaceAll'),
    close: t('editor.close'),
    'Go to line': t('editor.goToLine'),
    go: t('editor.go')
  }
}

/* 文件名 → 扩展名（大小写归一） */
function extensionOf(fileName: string): string {
  const lower = fileName.toLowerCase()
  if (lower === 'dockerfile') {
    return 'dockerfile'
  }
  const dot = lower.lastIndexOf('.')
  return dot >= 0 ? lower.slice(dot) : ''
}

/* legacy StreamLanguage 包装 */
function legacy(parser: Parameters<typeof StreamLanguage.define>[0]): Extension {
  return StreamLanguage.define(parser)
}

/*
 * 按扩展名懒加载语言包：
 *   - 官方 Lezer 语法优先；
 *   - 其余通过 legacy-modes 覆盖；
 *   - 未知扩展名返回空扩展（纯文本）。
 */
async function loadLanguage(fileName: string): Promise<Extension> {
  const ext = extensionOf(fileName)
  switch (ext) {
    case '.js':
    case '.mjs':
    case '.cjs':
    case '.jsx':
      return (await import('@codemirror/lang-javascript')).javascript({
        jsx: ext === '.jsx'
      })
    case '.ts':
    case '.mts':
    case '.cts':
    case '.tsx':
      return (await import('@codemirror/lang-javascript')).javascript({
        typescript: true,
        jsx: ext === '.tsx'
      })
    case '.json':
      return (await import('@codemirror/lang-json')).json()
    case '.html':
    case '.htm':
    case '.xml':
    case '.svg':
    case '.vue':
      return (await import('@codemirror/lang-html')).html()
    case '.css':
    case '.scss':
    case '.less':
      return (await import('@codemirror/lang-css')).css()
    case '.md':
    case '.markdown':
      return (await import('@codemirror/lang-markdown')).markdown()
    case '.py':
      return (await import('@codemirror/lang-python')).python()
    case '.java': {
      const { java } = await import('@codemirror/legacy-modes/mode/clike')
      return legacy(java)
    }
    case '.c':
    case '.h':
    case '.cpp':
    case '.cc':
    case '.hpp': {
      const { cpp } = await import('@codemirror/legacy-modes/mode/clike')
      return legacy(cpp)
    }
    case '.go': {
      const { go } = await import('@codemirror/legacy-modes/mode/go')
      return legacy(go)
    }
    case '.rs': {
      const { rust } = await import('@codemirror/legacy-modes/mode/rust')
      return legacy(rust)
    }
    case '.php':
      return (await import('@codemirror/lang-php')).php()
    case '.sql': {
      const { standardSQL } = await import('@codemirror/legacy-modes/mode/sql')
      return legacy(standardSQL)
    }
    case '.yml':
    case '.yaml': {
      const { yaml } = await import('@codemirror/legacy-modes/mode/yaml')
      return legacy(yaml)
    }
    case '.sh':
    case '.bash':
    case '.zsh': {
      const { shell } = await import('@codemirror/legacy-modes/mode/shell')
      return legacy(shell)
    }
    case '.rb': {
      const { ruby } = await import('@codemirror/legacy-modes/mode/ruby')
      return legacy(ruby)
    }
    case '.pl': {
      const { perl } = await import('@codemirror/legacy-modes/mode/perl')
      return legacy(perl)
    }
    case '.kt': {
      const { kotlin } = await import('@codemirror/legacy-modes/mode/clike')
      return legacy(kotlin)
    }
    case '.cs': {
      const { csharp } = await import('@codemirror/legacy-modes/mode/clike')
      return legacy(csharp)
    }
    case '.swift': {
      const { swift } = await import('@codemirror/legacy-modes/mode/swift')
      return legacy(swift)
    }
    case '.lua': {
      const { lua } = await import('@codemirror/legacy-modes/mode/lua')
      return legacy(lua)
    }
    case '.dockerfile': {
      const { dockerFile } = await import('@codemirror/legacy-modes/mode/dockerfile')
      return legacy(dockerFile)
    }
    case '.toml': {
      const { toml } = await import('@codemirror/legacy-modes/mode/toml')
      return legacy(toml)
    }
    default:
      return []
  }
}

/* 切换文件名时重载语言（异步结果按 token 丢弃过期项） */
async function applyLanguage(fileName: string): Promise<void> {
  const token = ++languageToken
  const extension = await loadLanguage(fileName)
  if (!view || token !== languageToken) {
    return
  }
  view.dispatch({ effects: languageCompartment.reconfigure(extension) })
}

/* 保存快捷键：⌘/Ctrl+S */
const saveKeymap = keymap.of([
  {
    key: 'Mod-s',
    preventDefault: true,
    run: () => {
      emit('save')
      return true
    }
  },
  indentWithTab
])

/* 自定义查找面板实例暴露的刷新方法 */
interface SearchPanelInstance {
  refreshCount: () => void
}

/*
 * 自定义查找面板：使用 Vue 组件渲染，彻底摆脱 CodeMirror 默认面板 DOM。
 * 面板 dom 由 CodeMirror 托管，Vue 应用在 mount / destroy 时对应创建与卸载。
 */
function createSearchPanel(view: EditorView): Panel {
  const dom = document.createElement('div')
  dom.className = 'editor-search-wrap'
  const app = createApp(EditorSearchPanel, { view })
  let instance: SearchPanelInstance | null = null
  return {
    dom,
    top: true,
    mount: () => {
      instance = app.mount(dom) as unknown as SearchPanelInstance
    },
    update: (update: ViewUpdate) => {
      if (update.docChanged) {
        instance?.refreshCount()
      }
    },
    destroy: () => {
      app.unmount()
    }
  }
}

/* 构建基础扩展 */
function baseExtensions(): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    foldGutter(),
    bracketMatching(),
    indentOnInput(),
    history(),
    drawSelection(),
    dropCursor(),
    rectangularSelection(),
    crosshairCursor(),
    highlightSelectionMatches(),
    search({ top: true, createPanel: createSearchPanel }),
    EditorState.allowMultipleSelections.of(true),
    EditorState.tabSize.of(2),
    EditorState.phrases.of(editorPhrases()),
    EditorView.contentAttributes.of({
      spellcheck: 'false',
      autocapitalize: 'off',
      autocomplete: 'off'
    }),
    themeCompartment.of(themeExtension(props.theme)),
    wrapCompartment.of(props.wrap ? EditorView.lineWrapping : []),
    saveKeymap,
    keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, ...searchKeymap]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        editedSinceMount = true
        const text = update.state.doc.toString()
        if (text !== value.value) {
          value.value = text
        }
        emitHistoryChange()
      }
      /* 光标 / 选区变化时通知宿主，用于工具栏激活态与链接预填 */
      if (update.docChanged || update.selectionSet) {
        emit('selection-change', currentSelection())
      }
    }),
    languageCompartment.of([])
  ]
}

/* 编辑器公开能力：供笔记等宿主工具栏调用（查找、插入、定位与聚焦） */
function toggleSearch(): void {
  if (!view) {
    return
  }
  /* 再次点击关闭面板，实现工具栏按钮的开关语义 */
  if (searchPanelOpen(view.state)) {
    closeSearchPanel(view)
    view.focus()
    return
  }
  openSearchPanel(view)
}

/* 当前选区详情：绝对偏移、选中文本与所覆盖的完整行 */
function currentSelection(): EditorSelection | null {
  if (!view) {
    return null
  }
  const selection = view.state.selection.main
  const lineFrom = view.state.doc.lineAt(selection.from).from
  /* 选区恰好结束在下一行行首时，不应把下一行纳入格式化范围 */
  const lineEnd = selection.to > selection.from ? selection.to - 1 : selection.to
  const lineTo = view.state.doc.lineAt(lineEnd).to
  return {
    from: selection.from,
    to: selection.to,
    text: view.state.sliceDoc(selection.from, selection.to),
    lineFrom,
    lineTo,
    lineText: view.state.sliceDoc(lineFrom, lineTo)
  }
}

/* 读取当前选区（工具栏格式化前获取） */
function getSelection(): EditorSelection | null {
  return currentSelection()
}

/* 按绝对偏移替换文本，并把选区定位到替换内容内的相对位置 */
function replaceRange(
  from: number,
  to: number,
  text: string,
  selectFrom?: number,
  selectTo?: number
): void {
  if (!view) {
    return
  }
  const start = from + (selectFrom ?? text.length)
  const end = from + (selectTo ?? selectFrom ?? text.length)
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: start, head: end },
    scrollIntoView: true
  })
  view.focus()
}

/* 在光标 / 选区处插入文本（图片 Markdown 片段等） */
function insertText(text: string): void {
  if (!view) {
    return
  }
  view.dispatch(view.state.replaceSelection(text))
  view.focus()
}

/* 跳转到指定行并置顶展示（Markdown 大纲跳转，与预览顶部对齐） */
function scrollToLine(line: number): void {
  if (!view) {
    return
  }
  const total = view.state.doc.lines
  const target = view.state.doc.line(Math.min(Math.max(1, line), total))
  view.dispatch({
    selection: { anchor: target.from },
    effects: EditorView.scrollIntoView(target.from, { y: 'start', yMargin: 12 })
  })
  view.focus()
}

/* 当前顶部可见行号（1 起）：用于源码行 ↔ 预览块的滚动对齐 */
function getTopLine(): number {
  const scroller = view?.scrollDOM
  if (!view || !scroller) {
    return 1
  }
  const block = view.lineBlockAtHeight(scroller.scrollTop)
  return view.state.doc.lineAt(block.from).number
}

/* 当前垂直滚动比例：0 为顶部，1 为底部（无法滚动时返回 0） */
function getScrollRatio(): number {
  const scroller = view?.scrollDOM
  if (!scroller) {
    return 0
  }
  const max = scroller.scrollHeight - scroller.clientHeight
  return max > 0 ? scroller.scrollTop / max : 0
}

function focus(): void {
  view?.focus()
}

/* 撤销一组编辑：工具栏按钮与快捷键共用同一实现 */
function undoChange(): void {
  if (!view) {
    return
  }
  undo(view)
  view.focus()
}

/* 重做一组编辑 */
function redoChange(): void {
  if (!view) {
    return
  }
  redo(view)
  view.focus()
}

/* 滚动事件：按动画帧合并后向上通知滚动比例 */
function onScrollerScroll(): void {
  if (scrollFrame) {
    return
  }
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    emit('scroll', getTopLine(), getScrollRatio())
  })
}

defineExpose({
  toggleSearch,
  insertText,
  scrollToLine,
  focus,
  undo: undoChange,
  redo: redoChange,
  getSelection,
  replaceRange,
  getTopLine,
  getScrollRatio
})

onMounted(() => {
  if (!hostRef.value) {
    return
  }
  const initial = createState()
  view = new EditorView({
    state: initial.state,
    parent: hostRef.value
  })
  view.scrollDOM.addEventListener('scroll', onScrollerScroll, { passive: true })
  if (initial.scrollTop > 0) {
    view.scrollDOM.scrollTop = initial.scrollTop
  }
  void applyLanguage(props.fileName)
  view.focus()
  emit('selection-change', currentSelection())
  emitHistoryChange()
})

/* 外部内容变化（切换文件 / 回填草稿）时同步到编辑器 */
watch(value, (next) => {
  if (!view) {
    return
  }
  const current = view.state.doc.toString()
  if (next !== current) {
    view.dispatch({
      changes: { from: 0, to: current.length, insert: next },
      /* 外部整体替换（格式化 / 切换文件等）后横向回到最左，避免长行内容停留在行尾 */
      effects: EditorView.scrollIntoView(0, { x: 'start', y: 'nearest' })
    })
  }
})

watch(
  () => props.theme,
  (theme) => {
    view?.dispatch({ effects: themeCompartment.reconfigure(themeExtension(theme)) })
  }
)

watch(
  () => props.wrap,
  (wrap) => {
    view?.dispatch({
      effects: wrapCompartment.reconfigure(wrap ? EditorView.lineWrapping : [])
    })
  }
)

watch(
  () => props.fileName,
  (fileName) => {
    void applyLanguage(fileName)
  }
)

onBeforeUnmount(() => {
  if (scrollFrame) {
    cancelAnimationFrame(scrollFrame)
    scrollFrame = 0
  }
  if (view && props.historyKey && editedSinceMount) {
    writeCachedState(props.historyKey, {
      json: view.state.toJSON({ history: historyField }),
      scrollTop: view.scrollDOM.scrollTop
    })
  }
  view?.scrollDOM.removeEventListener('scroll', onScrollerScroll)
  view?.destroy()
  view = null
})
</script>

<template>
  <div ref="hostRef" class="code-editor"></div>
</template>

<style scoped lang="scss">
.code-editor {
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: var(--desk-code-bg);
}

:deep(.cm-editor) {
  height: 100%;
}
</style>
