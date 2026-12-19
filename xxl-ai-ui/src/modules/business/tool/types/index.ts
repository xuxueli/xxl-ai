/**
 * @fileoverview 内置工具类型定义
 * @description 对应后端 BuiltinToolDTO（工具目录只读展示）
 * @author xxl-ai 2026-11-29
 */

/** 内置工具分类：fileTerminal-文件与终端（对齐 Desk） */
export type BuiltinToolCategory = 'fileTerminal'

/** 内置工具目录项 */
export interface BuiltinTool {
  /** 工具名称（与运行时注册名一致） */
  name: string
  /** 所属分类 */
  category: BuiltinToolCategory
  /** 是否只读（写操作需工作区权限） */
  readOnly: boolean
}
