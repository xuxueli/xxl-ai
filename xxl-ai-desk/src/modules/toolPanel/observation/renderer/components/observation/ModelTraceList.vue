<script setup lang="ts">
/*
 * 模型通讯列表：分页读取 trace 记录，支持查看完整请求 / 响应 / 工具调用与清空。
 * @author xuxueli 2026-11-01
 */
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { usePagedList } from '@modules/toolPanel/observation/renderer/composables/usePagedList'
import { formatLocaleDateTime } from '@modules/common/renderer/utils/format'
import {
  previewOfTrace,
  tracePhaseText,
  tracePreviewTag,
  traceStatusText
} from '@modules/toolPanel/observation/renderer/utils/observationDisplay'
import ModelTraceDetailDialog from '@modules/toolPanel/observation/renderer/components/observation/ModelTraceDetailDialog.vue'
import type { LlmTraceDTO } from '@modules/toolPanel/observation/shared'

const props = defineProps<{
  /* 当前会话 */
  sessionId: string
  /* 面板是否处于可见激活态：按需加载 + 轮询刷新 */
  active?: boolean
}>()

/* 分页、可见性刷新与轮询统一由 usePagedList 处理 */
const { items, total, page, pageSize, loading, error, changePage } =
  usePagedList<LlmTraceDTO>({
    sessionId: () => props.sessionId,
    active: () => Boolean(props.active),
    fetchPage: (query) => api.observation.traces(query)
  })

/* 预生成摘要：避免模板中重复解析 JSON；头部只展示 Token 总量，分项留在详情 */
const rows = computed(() =>
  items.value.map((item) => ({
    item,
    preview: previewOfTrace(item),
    tokens: item.inputTokens + item.outputTokens
  }))
)

/* 详情弹窗 */
const detailVisible = ref(false)
const detail = ref<LlmTraceDTO | null>(null)

/* 打开详情 */
function openDetail(item: LlmTraceDTO): void {
  detail.value = item
  detailVisible.value = true
}

/* 清空本会话通讯记录 */
async function clearTraces(): Promise<void> {
  try {
    await ElMessageBox.confirm(t('toolPanel.observation.clearConfirm'), t('toolPanel.observation.clear'), {
      type: 'warning',
      appendTo: document.body
    })
  } catch {
    return
  }
  try {
    await api.observation.clearTraces(Number(props.sessionId) || 0)
    changePage(1)
    ElMessage.success(t('toolPanel.observation.cleared'))
  } catch (cause) {
    ElMessage.error(ipcErrorMessage(cause))
  }
}
</script>

<template>
  <div class="observation-list">
    <div class="trace-toolbar">
      <span class="trace-total">{{ t('toolPanel.observation.traceTotal', [total]) }}</span>
      <el-button size="small" :disabled="total === 0" @click="clearTraces">
        {{ t('toolPanel.observation.clear') }}
      </el-button>
    </div>

    <div v-if="loading" class="observation-empty">{{ t('toolPanel.observation.loading') }}</div>
    <div v-else-if="error" class="observation-empty">{{ error }}</div>
    <div v-else-if="rows.length === 0" class="observation-empty">{{ t('toolPanel.observation.empty') }}</div>
    <div v-else class="observation-rows">
      <button
        v-for="row in rows"
        :key="row.item.id"
        type="button"
        class="observation-row"
        @click="openDetail(row.item)"
      >
        <div class="observation-row-head">
          <span class="observation-meta observation-time">{{ formatLocaleDateTime(row.item.addTime) }}</span>
          <span class="observation-model">{{ row.item.modelId }}</span>
          <span class="observation-meta">{{ tracePhaseText(row.item.phase) }}</span>
          <span class="observation-status" :class="row.item.status">
            {{ traceStatusText(row.item.status) }}
          </span>
          <span class="observation-meta">{{ row.item.durationMs }}ms</span>
          <span v-if="row.item.turnId > 0" class="observation-meta">
            {{ t('toolPanel.observation.messageId') }}#{{ row.item.turnId }}
          </span>
          <span class="observation-meta">{{ t('toolPanel.observation.tokensTotal') }} {{ row.tokens }}</span>
        </div>
        <div class="observation-text" :class="row.preview.kind" :title="row.preview.text">
          <span v-if="tracePreviewTag(row.preview.kind)" class="observation-tag">
            {{ tracePreviewTag(row.preview.kind) }}
          </span>
          <span v-if="row.preview.kind === 'tool' && row.preview.tools?.length" class="observation-tools">
            <span
              v-for="(tool, index) in row.preview.tools || []"
              :key="index"
              class="observation-tool"
              :class="{ error: tool.isError }"
            >
              <span class="observation-tool-name">{{ tool.name }}</span>
              <span v-if="tool.detail" class="observation-tool-detail">{{ tool.detail }}</span>
            </span>
          </span>
          <span v-else class="observation-text-body">{{ row.preview.text || t('toolPanel.observation.emptyContent') }}</span>
        </div>
      </button>
    </div>

    <div class="observation-footer">
      <el-pagination
        :current-page="page"
        :page-size="pageSize"
        :total="total"
        layout="prev, pager, next"
        small
        @current-change="changePage"
      />
    </div>

    <ModelTraceDetailDialog v-model="detailVisible" :trace="detail" />
  </div>
</template>

<style scoped lang="scss">
@use './observationList.scss';

/* 顶部工具条：总条数 + 清空操作 */
.trace-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px 2px;
}

.trace-total {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

/* 模型 ID：胶囊样式，超长省略，避免挤压同行其它字段 */
.observation-model {
  max-width: 180px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--desk-selected-bg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 状态结果：纯文本展示，失败 / 中止单独着色 */
.observation-status.error {
  color: var(--el-color-danger);
}

.observation-status.aborted {
  color: var(--el-color-warning);
}

/* 工具调用摘要：名称 + 主要参数，表达「请求调用」而非已执行记录 */
.observation-tools {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
}

.observation-tool {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.observation-tool-name {
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--desk-selected-bg);
  color: var(--desk-text-secondary);
  font-family: var(--desk-font-mono, monospace);
  font-size: var(--desk-font-xs);
  line-height: 18px;
}

.observation-tool-detail {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.observation-tool.error .observation-tool-name {
  color: var(--el-color-danger);
}
</style>
