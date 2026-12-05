<script setup lang="ts">
/*
 * 长期记忆页：扩展中心「长期记忆」子页，只承载已存在的记忆记录与管理。
 * @author xuxueli 2026-12-05
 */
import { t } from '@modules/common/renderer/i18n'
import { PluginCenterShell } from '@modules/plugin/plugin/renderer'
import MemoryList from '../components/MemoryList.vue'
</script>

<template>
  <PluginCenterShell :title="t('plugin.memory')" :description="t('memory.intro')">
    <div class="memory-body">
      <MemoryList />
    </div>
  </PluginCenterShell>
</template>

<style scoped lang="scss">
/* 正文：在外壳滚动区内补充左右与底部间距 */
.memory-body {
  padding: 0 28px 32px;
  font-size: var(--desk-font-base);
  --el-font-size-base: var(--desk-font-base);
}
</style>
