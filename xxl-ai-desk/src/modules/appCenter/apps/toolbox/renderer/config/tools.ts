/*
 * 工具箱唯一目录：分组顺序、工具标题与入口组件只在此维护。
 * @author xuxueli 2026-11-29
 */

import type { Component } from 'vue'
import { Clock, DataLine, Document, Lock, Operation, Switch } from '@element-plus/icons-vue'
import JsonTool from '../components/tools/JsonTool.vue'
import EncodingTool from '../components/tools/EncodingTool.vue'
import TimestampTool from '../components/tools/TimestampTool.vue'
import DiffTool from '../components/tools/DiffTool.vue'
import TextTool from '../components/tools/TextTool.vue'
import HashTool from '../components/tools/HashTool.vue'

/* 工具分组 */
export const TOOL_GROUPS = ['data', 'text', 'time', 'digest'] as const
export type ToolGroup = (typeof TOOL_GROUPS)[number]

/* 工具条目 */
export interface ToolboxTool {
  id: string
  group: ToolGroup
  titleKey: string
  descKey: string
  icon: Component
  component: Component
}

/* 工具列表：顺序即导航展示顺序 */
export const TOOLBOX_TOOLS: ToolboxTool[] = [
  {
    id: 'json',
    group: 'data',
    titleKey: 'toolbox.tool.json.title',
    descKey: 'toolbox.tool.json.desc',
    icon: DataLine,
    component: JsonTool
  },
  {
    id: 'encoding',
    group: 'data',
    titleKey: 'toolbox.tool.encoding.title',
    descKey: 'toolbox.tool.encoding.desc',
    icon: Switch,
    component: EncodingTool
  },
  {
    id: 'diff',
    group: 'text',
    titleKey: 'toolbox.tool.diff.title',
    descKey: 'toolbox.tool.diff.desc',
    icon: Operation,
    component: DiffTool
  },
  {
    id: 'text',
    group: 'text',
    titleKey: 'toolbox.tool.text.title',
    descKey: 'toolbox.tool.text.desc',
    icon: Document,
    component: TextTool
  },
  {
    id: 'timestamp',
    group: 'time',
    titleKey: 'toolbox.tool.timestamp.title',
    descKey: 'toolbox.tool.timestamp.desc',
    icon: Clock,
    component: TimestampTool
  },
  {
    id: 'hash',
    group: 'digest',
    titleKey: 'toolbox.tool.hash.title',
    descKey: 'toolbox.tool.hash.desc',
    icon: Lock,
    component: HashTool
  }
]
