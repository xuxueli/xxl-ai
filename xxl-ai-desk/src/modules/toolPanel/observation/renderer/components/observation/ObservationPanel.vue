<script setup lang="ts">
/*
 * 会话观测面板：内层 Tab（会话信息 / 会话消息 / 模型通讯），内容按会话隔离。
 *   - 入口是否展示由 ToolPanel 按开发者模式控制，数据始终记录；
 *   - 大列表分页交给子组件，本组件只负责 Tab 切换与切会话复位。
 * @author xuxueli 2026-11-01
 */
import { ref, watch } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import SessionInfoPanel from '@modules/toolPanel/observation/renderer/components/observation/SessionInfoPanel.vue'
import SessionMessageList from '@modules/toolPanel/observation/renderer/components/observation/SessionMessageList.vue'
import ModelTraceList from '@modules/toolPanel/observation/renderer/components/observation/ModelTraceList.vue'

const props = defineProps<{
  /* 当前会话 */
  sessionId: string
  /* 面板是否处于可见激活态（用于按需加载与轮询刷新） */
  active?: boolean
}>()

/* 内层 Tab：会话信息 / 会话消息 / 模型通讯 */
const activeTab = ref<'info' | 'messages' | 'traces'>('info')

/* 切换会话回到会话信息，避免停留在上一会话的列表页 */
watch(
  () => props.sessionId,
  () => {
    activeTab.value = 'info'
  }
)
</script>

<template>
  <div class="observation-panel">
    <el-tabs v-model="activeTab" class="observation-tabs">
      <el-tab-pane :label="t('toolPanel.observation.info')" name="info" lazy>
        <SessionInfoPanel
          :session-id="props.sessionId"
          :active="Boolean(props.active) && activeTab === 'info'"
        />
      </el-tab-pane>
      <el-tab-pane :label="t('toolPanel.observation.messages')" name="messages" lazy>
        <SessionMessageList
          :session-id="props.sessionId"
          :active="Boolean(props.active) && activeTab === 'messages'"
        />
      </el-tab-pane>
      <el-tab-pane :label="t('toolPanel.observation.traces')" name="traces" lazy>
        <ModelTraceList
          :session-id="props.sessionId"
          :active="Boolean(props.active) && activeTab === 'traces'"
        />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<style scoped lang="scss">
.observation-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

/* Tab 头压缩高度，列表占满剩余空间 */
.observation-tabs {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

/* Tab 头与其它工具面板的二级工具栏对齐 */
.observation-tabs :deep(.el-tabs__header) {
  margin: 0;
  padding: 0 8px;
  height: var(--desk-toolbar-height);
  background: var(--desk-bg-elevated);
}

.observation-tabs :deep(.el-tabs__item) {
  height: var(--desk-toolbar-height);
  line-height: var(--desk-toolbar-height);
  font-size: var(--desk-font-sm);
  color: var(--desk-text-secondary);
}

.observation-tabs :deep(.el-tabs__item.is-active) {
  color: var(--desk-primary);
}

/* 底部指示线收敛为 1px，与其它工具条边框一致 */
.observation-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
  background: var(--desk-border);
}

.observation-tabs :deep(.el-tabs__content) {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.observation-tabs :deep(.el-tab-pane) {
  height: 100%;
}
</style>
