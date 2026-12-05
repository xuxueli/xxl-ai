<script setup lang="ts">
/*
 * 长期记忆抽屉：右侧查看 / 修改单个项目的长期记忆。
 * @author xuxueli 2026-12-05
 */
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { MarkdownBlock } from '@modules/common/renderer/components'
import { useMemoryStore } from '@modules/plugin/memory/renderer/store'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { t } from '@modules/common/renderer/i18n'
import { MEMORY_MAX_CHARS } from '@modules/plugin/memory/shared'
import type { MemoryDTO } from '@modules/plugin/memory/shared'

/* 抽屉模式：查看只读，修改可编辑 */
const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{
  /* 当前记忆记录 */
  memory: MemoryDTO
  /* 交互模式 */
  mode: 'view' | 'edit'
}>()

const store = useMemoryStore()
const content = ref('')
const saving = ref(false)

/* 标题随模式变化 */
const title = computed(() =>
  props.mode === 'edit'
    ? t('memory.editTitle', [props.memory.projectName])
    : t('memory.viewTitle', [props.memory.projectName])
)

/* 打开时同步当前记录；编辑期间后台更新不覆盖未保存输入 */
watch(
  [visible, () => props.memory.projectId],
  ([opened]) => {
    if (opened) {
      content.value = props.memory.content
    }
  },
  { immediate: true }
)

/* 保存：清空内容属于破坏性操作，需二次确认 */
async function onSave(): Promise<void> {
  const clearing = !content.value.trim() && Boolean(props.memory.content.trim())
  if (clearing) {
    try {
      await ElMessageBox.confirm(
        t('memory.clearConfirm', [props.memory.projectName]),
        t('memory.clearTitle'),
        {
          type: 'warning',
          confirmButtonText: t('memory.clear'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
  }
  saving.value = true
  try {
    await store.saveMemory(props.memory.projectId, content.value)
    ElMessage.success(clearing ? t('memory.cleared') : t('common.saved'))
    visible.value = false
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :title="title" size="640px" append-to-body class="memory-drawer">
    <MarkdownBlock v-if="mode === 'view'" :content="memory.content" class="memory-view" />
    <el-input
      v-else
      v-model="content"
      class="memory-editor"
      type="textarea"
      :rows="20"
      :maxlength="MEMORY_MAX_CHARS"
      show-word-limit
      :placeholder="t('memory.placeholder')"
    />
    <template #footer>
      <el-button v-if="mode === 'view'" @click="visible = false">
        {{ t('common.close') }}
      </el-button>
      <template v-else>
        <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="onSave">
          {{ t('common.save') }}
        </el-button>
      </template>
    </template>
  </el-drawer>
</template>

<style scoped lang="scss">
.memory-view {
  flex: 1;
  min-height: 0;
  overflow: auto;
  font-size: var(--desk-font-base);
}

:global(.memory-drawer .el-drawer__header) {
  margin-bottom: 8px;
  padding-bottom: 0;
}

/* 正文改为纵向 flex：查看区 / 编辑区自行占满剩余高度，避免双滚动 */
:global(.memory-drawer .el-drawer__body) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-top: 12px;
}

/* 编辑区撑满抽屉正文高度，避免输入框偏矮 */
.memory-editor {
  flex: 1;
  width: 100%;
  min-height: 0;
}

.memory-editor :deep(.el-textarea__inner) {
  height: 100%;
  min-height: 0;
  resize: none;
}

:global(.memory-drawer) {
  --el-font-size-base: var(--desk-font-base);
  max-width: calc(100vw - 44px);
}
</style>
