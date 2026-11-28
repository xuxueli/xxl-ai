<script setup lang="ts">
/*
 * 项目记忆页：扩展中心「项目记忆」子页，按项目维度承载记忆列表与管理。
 * @author xuxueli 2026-11-29
 */
import { t } from '@modules/common/renderer/i18n'
import { PluginCenterShell } from '@modules/plugin/plugin/renderer'
import ProjectMemoryList from '../components/ProjectMemoryList.vue'
</script>

<template>
  <PluginCenterShell :title="t('plugin.memory')" :description="t('project.memoryIntro')">
    <div class="project-body">
      <ProjectMemoryList />
    </div>
  </PluginCenterShell>
</template>

<style scoped lang="scss">
/* 正文：在外壳滚动区内补充左右与底部间距 */
.project-body {
  padding: 0 28px 32px;
  font-size: var(--desk-font-base);
  --el-font-size-base: var(--desk-font-base);
}
</style>
