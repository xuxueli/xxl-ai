<script setup lang="ts">
/*
 * 侧栏列表行：新建对话 / 子菜单项 / 项目与会话行共用同一套行高、圆角与选中态。
 * @author xuxueli 2026-10-25
 */
withDefaults(
  defineProps<{
    /* 是否选中（浅底 + 轻字重） */
    active?: boolean
    /* 左缩进（二级菜单：让选中背景比一级菜单更靠右） */
    indent?: number
    /* 紧凑行高（项目下会话） */
    dense?: boolean
    /* 行标题（用于悬浮提示，可省略） */
    title?: string
    /* 行右侧角标文案（空串不展示） */
    badge?: string
  }>(),
  { active: false, indent: 0, dense: false, title: '', badge: '' }
)
const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <div
    class="sidebar-row"
    :class="{ active, dense }"
    :style="indent ? { marginLeft: `${indent}px` } : undefined"
    :title="title"
    @click="emit('click')"
  >
    <slot name="icon"></slot>
    <span class="sidebar-row-label">
      <span class="sidebar-row-text"><slot></slot></span>
      <span v-if="badge" class="sidebar-row-badge">{{ badge }}</span>
    </span>
    <span v-if="$slots.actions" class="sidebar-row-actions">
      <slot name="actions"></slot>
    </span>
  </div>
</template>

<style scoped lang="scss">
.sidebar-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  /* 列表容器左右内边距 10px + 行内边距 6px = 16px，与侧栏标题文案齐平 */
  padding: 0 6px;
  /* 固定行高，保证各板块子菜单项高度一致 */
  height: 36px;
  margin-bottom: 2px;
  border-radius: var(--desk-radius-md);
  cursor: pointer;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-base);
  font-weight: 400;
  transition: background var(--desk-motion-fast) var(--desk-motion-ease);
  -webkit-app-region: no-drag;
}

.sidebar-row.dense {
  height: 30px;
}

.sidebar-row:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.sidebar-row.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
  font-weight: 500;
}

/* 当前项左侧品牌指示条：选中态不只靠底色明度区分 */
.sidebar-row.active::before {
  content: '';
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 1px;
  width: 2px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-primary);
}

.sidebar-row.dense.active::before {
  top: 6px;
  bottom: 6px;
}

.sidebar-row-label {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}

.sidebar-row-text {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 紧贴标题右侧的角标：弱底主色小标签，与标题垂直居中对齐 */
.sidebar-row-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
}

/*
 * 行内操作：仅悬浮时展示，避免非选中行常驻图标。
 * 用 visibility 隐藏而不是 display:none：下拉弹层的锚点就在此处，display:none 会让锚点尺寸变为 0，
 * 弹层打开 / 关闭时会回落到窗口左上角（与 macOS 红黄绿按钮重叠）。
 */
.sidebar-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  visibility: hidden;
}

.sidebar-row:hover .sidebar-row-actions {
  visibility: visible;
}
</style>
