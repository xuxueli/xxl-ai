<script setup lang="ts">
/*
 * 工具工作区外壳：标题、说明与内容容器。
 * @author xuxueli 2026-11-29
 */
import { t } from '@modules/common/renderer/i18n'
import type { ToolboxTool } from '../config/tools'

defineProps<{
  /* 当前工具 */
  tool: ToolboxTool
}>()
</script>

<template>
  <section class="toolbox-panel">
    <header class="toolbox-panel-head">
      <span class="toolbox-panel-icon">
        <el-icon><component :is="tool.icon" /></el-icon>
      </span>
      <div class="toolbox-panel-copy">
        <h2 class="toolbox-panel-title">{{ t(tool.titleKey) }}</h2>
        <p class="toolbox-panel-desc">{{ t(tool.descKey) }}</p>
      </div>
    </header>
    <div class="toolbox-panel-body">
      <slot />
    </div>
  </section>
</template>

<style scoped lang="scss">
.toolbox-panel {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--desk-bg);
}

/* 标题区保持紧凑：图标 + 标题 + 说明合计约 50px，避免挤占工具工作区 */
.toolbox-panel-head {
  flex-shrink: 0;
  padding: 7px 16px 6px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 1px solid var(--desk-border);
  background: var(--desk-surface-content);
}

.toolbox-panel-icon {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  border-radius: var(--desk-radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
  font-size: var(--desk-font-base);
}

.toolbox-panel-copy {
  min-width: 0;
}

.toolbox-panel-title {
  margin: 0;
  color: var(--desk-text);
  font-size: var(--desk-font-base);
  font-weight: 600;
  line-height: 1.3;
}

.toolbox-panel-desc {
  margin: 1px 0 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 1.35;
}

.toolbox-panel-body {
  flex: 1;
  min-height: 0;
  padding: 12px 16px 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
