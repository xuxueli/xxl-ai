/*
 * 通用空状态：统一空图标尺寸、描述文案与「提示 + 动作」布局。
 * @author xuxueli 2026-12-19
 */
<script setup lang="ts">
withDefaults(
  defineProps<{
    /* 空状态描述文案 */
    description?: string
    /* 补充提示文案（可选） */
    tip?: string
    /* 空状态插图尺寸 */
    size?: number
  }>(),
  { description: '', tip: '', size: 80 }
)
</script>

<template>
  <el-empty :description="description" :image-size="size">
    <div v-if="tip" class="desk-empty-tip">{{ tip }}</div>
    <div v-if="$slots.default" class="desk-empty-actions">
      <slot />
    </div>
  </el-empty>
</template>

<style scoped lang="scss">
.desk-empty-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
}

.desk-empty-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
