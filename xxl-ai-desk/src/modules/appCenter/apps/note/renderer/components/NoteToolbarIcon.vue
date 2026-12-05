<script setup lang="ts">
/*
 * 笔记工具栏图标：统一 24 网格细线图标，保证尺寸、线宽与视觉重量一致。
 * @author xuxueli 2026-11-14
 */
import {
  NOTE_TOOLBAR_ICONS,
  type NoteToolbarIconName
} from '@modules/appCenter/apps/note/renderer/components/toolbarIcons'

defineProps<{
  /* 图标名称 */
  name: NoteToolbarIconName
}>()

/*
 * 视觉尺寸归一：不同图标的墨迹高度差异较大，
 * 通过逐个调整 viewBox，把常规图标在 15px 盒子里的可见高度统一到约 12px；
 * 分隔线、更多点阵等本身为横向线条，保持原始形态不参与归一。
 */
const ICON_VIEWBOX: Partial<Record<NoteToolbarIconName, string>> = {
  undo: '1.06 1.06 20.88 20.88',
  redo: '1.06 1.06 20.88 20.88',
  heading: '0.94 0.94 22.13 22.13',
  bold: '0.94 0.94 22.13 22.13',
  italic: '0.94 0.94 22.13 22.13',
  strike: '0.94 0.94 22.13 22.13',
  formula: '0.94 0.94 22.13 22.13',
  quote: '4.5 4.5 15 15',
  link: '-1.48 -1.48 26.96 26.96',
  help: '-1.56 -1.56 27.13 27.13',
  close: '3.44 3.44 17.13 17.13',
  modeEdit: '0 -0.5 24 24',
  modePreview: '2 2 20 20'
}
</script>

<template>
  <svg
    class="note-toolbar-icon desk-svg-icon"
    :viewBox="ICON_VIEWBOX[name] ?? '0 0 24 24'"
    aria-hidden="true"
    v-html="NOTE_TOOLBAR_ICONS[name]"
  />
</template>

<style scoped lang="scss">
/* 统一图标尺寸：与项目名左侧图标一致（--desk-font-md = 15px） */
.note-toolbar-icon {
  width: var(--desk-font-md);
  height: var(--desk-font-md);
  flex-shrink: 0;
}
</style>
