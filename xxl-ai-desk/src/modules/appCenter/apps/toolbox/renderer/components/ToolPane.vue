<script setup lang="ts">
/*
 * 工具面板容器：统一的标题栏、操作区与内容区。
 * @author xuxueli 2026-11-29
 */
defineProps<{
  /* 面板标题 */
  title: string
}>()
</script>

<template>
  <section class="tool-pane">
    <header class="tool-pane-head">
      <span class="tool-pane-title">{{ title }}</span>
      <div class="tool-pane-actions">
        <slot name="actions" />
      </div>
    </header>
    <div class="tool-pane-body">
      <slot />
    </div>
  </section>
</template>

<style scoped lang="scss">
.tool-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-elevated);
}

.tool-pane-head {
  flex-shrink: 0;
  min-height: var(--desk-panel-header-height);
  padding: 4px 8px 4px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--desk-border);
}

.tool-pane-title {
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  font-weight: 600;
}

/* 操作区占满标题栏剩余宽度：窄面板下换行而不是溢出 */
.tool-pane-actions {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 4px;
}

.tool-pane-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
