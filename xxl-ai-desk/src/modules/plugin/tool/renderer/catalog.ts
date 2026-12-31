/*
 * 内置工具目录（扩展中心内静态目录）：
 *   - 描述内置工具的名称、分类与读写属性，供「扩展中心 → 内置工具」页面只读展示；
 *   - 工具名必须与 harness/worker/tool 注册表保持一致，新增工具需两处同步；
 *   - 是否启用由 Agent 配置决定，本目录只描述能力。
 * @author xuxueli 2026-10-25
 */

/* 内置工具分类：fileTerminal 文件与终端 / browser 浏览器 / computer 电脑操控 / interaction 人机交互（均可开关） */
export type BuiltinToolCategoryKey = 'fileTerminal' | 'browser' | 'computer' | 'interaction'

/* 工具目录项 */
export interface BuiltinToolCatalogItem {
  /* 工具名（与内置工具注册表一致） */
  name: string
  /* 所属分类 */
  category: BuiltinToolCategoryKey
  /* 工具名称文案 key */
  titleKey: string
  /* 工具说明文案 key */
  descriptionKey: string
  /* 是否只读工具（写操作需工作区内修改及以上权限，仅可查看档位不装配） */
  readOnly: boolean
}

/* 分类定义 */
export interface BuiltinToolCategory {
  /* 分类标识 */
  key: BuiltinToolCategoryKey
  /* 分类标题文案 key */
  titleKey: string
  /* 分类说明文案 key */
  descriptionKey: string
}

/* 内置工具分类列表（展示顺序即渲染顺序） */
export const BUILTIN_TOOL_CATEGORIES: BuiltinToolCategory[] = [
  {
    key: 'fileTerminal',
    titleKey: 'plugin.builtinTool.category.fileTerminal',
    descriptionKey: 'plugin.builtinTool.categoryDesc.fileTerminal'
  },
  {
    key: 'browser',
    titleKey: 'plugin.builtinTool.category.browser',
    descriptionKey: 'plugin.builtinTool.categoryDesc.browser'
  },
  {
    key: 'computer',
    titleKey: 'plugin.builtinTool.category.computer',
    descriptionKey: 'plugin.builtinTool.categoryDesc.computer'
  },
  {
    key: 'interaction',
    titleKey: 'plugin.builtinTool.category.interaction',
    descriptionKey: 'plugin.builtinTool.categoryDesc.interaction'
  }
]

/* 内置工具目录（顺序即页面展示顺序） */
export const BUILTIN_TOOL_CATALOG: BuiltinToolCatalogItem[] = [
  {
    name: 'read',
    category: 'fileTerminal',
    titleKey: 'chat.tool.readFile',
    descriptionKey: 'plugin.builtinTool.desc.readFile',
    readOnly: true
  },
  {
    name: 'glob',
    category: 'fileTerminal',
    titleKey: 'chat.tool.globFiles',
    descriptionKey: 'plugin.builtinTool.desc.globFiles',
    readOnly: true
  },
  {
    name: 'grep',
    category: 'fileTerminal',
    titleKey: 'chat.tool.grepFiles',
    descriptionKey: 'plugin.builtinTool.desc.grepFiles',
    readOnly: true
  },
  {
    name: 'write',
    category: 'fileTerminal',
    titleKey: 'chat.tool.writeFile',
    descriptionKey: 'plugin.builtinTool.desc.writeFile',
    readOnly: false
  },
  {
    name: 'edit',
    category: 'fileTerminal',
    titleKey: 'chat.tool.editFile',
    descriptionKey: 'plugin.builtinTool.desc.editFile',
    readOnly: false
  },
  {
    name: 'bash',
    category: 'fileTerminal',
    titleKey: 'chat.tool.command',
    descriptionKey: 'plugin.builtinTool.desc.command',
    readOnly: false
  },
  {
    name: 'browser_open',
    category: 'browser',
    titleKey: 'chat.tool.openBrowser',
    descriptionKey: 'plugin.builtinTool.desc.openBrowser',
    readOnly: true
  },
  {
    name: 'browser_read',
    category: 'browser',
    titleKey: 'chat.tool.readBrowser',
    descriptionKey: 'plugin.builtinTool.desc.readBrowser',
    readOnly: true
  },
  {
    name: 'browser_operate',
    category: 'browser',
    titleKey: 'chat.tool.operateBrowser',
    descriptionKey: 'plugin.builtinTool.desc.operateBrowser',
    readOnly: false
  },
  {
    name: 'computer_read',
    category: 'computer',
    titleKey: 'chat.tool.observeComputer',
    descriptionKey: 'plugin.builtinTool.desc.observeComputer',
    readOnly: true
  },
  {
    name: 'computer_operate',
    category: 'computer',
    titleKey: 'chat.tool.operateComputer',
    descriptionKey: 'plugin.builtinTool.desc.operateComputer',
    readOnly: false
  },
  {
    name: 'ask_user',
    category: 'interaction',
    titleKey: 'chat.tool.askUser',
    descriptionKey: 'plugin.builtinTool.desc.askUser',
    readOnly: true
  }
]
