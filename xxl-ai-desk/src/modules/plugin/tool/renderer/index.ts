/*
 * plugin/tool 渲染层公共出口：内置工具能力目录（只读展示）。
 *   - 工具实现在 harness/worker/tool，本目录只维护产品展示白名单；
 *   - 新增内置工具需同步 catalog 与 harness 注册表。
 * @author xuxueli 2026-11-29
 */

export { BUILTIN_TOOL_CATALOG, BUILTIN_TOOL_CATEGORIES } from './catalog'
export type {
  BuiltinToolCategory,
  BuiltinToolCategoryKey,
  BuiltinToolCatalogItem
} from './catalog'
