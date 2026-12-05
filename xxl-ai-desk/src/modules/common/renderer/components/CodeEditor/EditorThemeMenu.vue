<script setup lang="ts">
/*
 * 编辑器主题菜单：文件工具与笔记工具栏共用，选择后由调用方持久化。
 * @author xuxueli 2026-11-15
 */
import DeskTooltip from '@modules/common/renderer/components/DeskTooltip/index.vue'
import PaletteIcon from '@modules/common/renderer/components/icons/PaletteIcon.vue'
import { t } from '@modules/common/renderer/i18n'
import {
  EDITOR_THEMES,
  type EditorThemeId
} from '@modules/common/renderer/components/CodeEditor/editorThemes'

defineProps<{
  /* 当前编辑器主题 */
  theme: EditorThemeId
  /* 悬浮提示与无障碍名称 */
  title: string
  /* 是否禁用：无编辑内容时不可切换 */
  disabled?: boolean
}>()

const emit = defineEmits<{ select: [theme: EditorThemeId] }>()
</script>

<template>
  <DeskTooltip :content="title">
    <el-dropdown
      trigger="click"
      :disabled="disabled"
      @command="(command: string) => emit('select', command as EditorThemeId)"
    >
      <button class="desk-toolbar-btn" :disabled="disabled" :aria-label="title">
        <PaletteIcon class="theme-icon" />
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-for="option in EDITOR_THEMES" :key="option.id" :command="option.id">
            <div class="theme-option">
              <span :class="{ 'theme-active': option.id === theme }">{{ t(option.labelKey) }}</span>
              <el-icon
                class="theme-check"
                :class="{ 'theme-check-hidden': option.id !== theme }"
                aria-hidden="true"
              >
                <Check />
              </el-icon>
            </div>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </DeskTooltip>
</template>

<style scoped lang="scss">
/* 自绘图标：与工具栏图标保持同一视觉尺寸 */
.theme-icon {
  width: var(--desk-font-md);
  height: var(--desk-font-md);
}

/* 当前主题：主色标识，选中项文字不再加粗，避免菜单宽度随选择变化 */
.theme-active {
  color: var(--desk-primary);
}

/* 主题下拉项：名称居左、对勾占位常驻，宽度由最长名称统一决定 */
.theme-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--desk-font-xs);
  width: 100%;
}

.theme-check {
  color: var(--desk-primary);
  flex-shrink: 0;
}

.theme-check-hidden {
  visibility: hidden;
}
</style>
