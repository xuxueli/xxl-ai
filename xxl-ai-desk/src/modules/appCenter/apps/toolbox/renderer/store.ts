/*
 * 工具箱输入态：模块级单例，切换页面后返回仍保留各工具输入与选项。
 * @author xuxueli 2026-12-19
 */
import { reactive } from 'vue'

/* 各工具输入态：组件通过 toRef 绑定到字段，页面卸载后数据仍留在内存 */
export const toolboxState = reactive({
  json: {
    input: '',
    indent: '2',
    treeMode: 'expanded' as 'expanded' | 'collapsed'
  },
  encoding: {
    input: '',
    kind: 'base64',
    direction: 'encode'
  },
  diff: {
    original: '',
    changed: '',
    view: 'unified'
  },
  text: {
    input: '',
    output: ''
  },
  timestamp: {
    unit: 'seconds',
    timestampInput: String(Math.floor(Date.now() / 1000)),
    datetimeInput: new Date() as Date | null
  },
  hash: {
    input: '',
    algorithm: 'SHA-256',
    result: '',
    resultAlgorithm: 'SHA-256',
    failed: false
  }
})
