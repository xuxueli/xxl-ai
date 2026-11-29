<script setup lang="ts">
/*
 * 分段选择器：工具箱内的模式 / 算法 / 视图切换共用。
 * 视觉与工具箱成组动作一致，样式统一维护在 styles/toolbox.scss。
 * @author xuxueli 2026-11-29
 */
defineProps<{
  /* 选项值即展示文案 */
  options: Array<{ value: string; label: string }>
}>()

const model = defineModel<string>({ required: true })
</script>

<template>
  <div class="toolbox-segmented" role="group">
    <button
      v-for="option in options"
      :key="option.value"
      class="toolbox-segmented-item"
      :class="{ active: model === option.value }"
      type="button"
      :aria-pressed="model === option.value"
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </div>
</template>
