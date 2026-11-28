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
import { formatLocaleTime } from '@modules/common/renderer/utils/format'
import { previewOfTrace, previewTag, traceStatusText } from '@modules/toolPanel/observation/renderer/utils/observationDisplay'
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

/* 预生成摘要：避免模板中重复解析 JSON */
const rows = computed(() =>
  items.value.map((item) => ({ item, preview: previewOfTrace(item) }))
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
          <span class="observation-step">#{{ row.item.step }}</span>
          <span class="observation-model">{{ row.item.modelId }}</span>
          <span class="observation-status" :class="row.item.status">
            {{ traceStatusText(row.item.status) }}
          </span>
          <span class="observation-meta">{{ row.item.durationMs }}ms</span>
          <span class="observation-meta">{{ row.item.inputTokens }}/{{ row.item.outputTokens }}</span>
          <span class="observation-meta">{{ t('toolPanel.observation.tools') }} {{ row.item.toolCalls.length }}</span>
          <span class="observation-meta">{{ formatLocaleTime(row.item.addTime) }}</span>
        </div>
        <div class="observation-text" :class="row.preview.kind">
          <span v-if="previewTag(row.preview.kind)" class="observation-tag">
            {{ previewTag(row.preview.kind) }}
          </span>
          <span class="observation-text-body">{{ row.preview.text }}</span>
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

/* 步骤号：略强于普通元信息 */
.observation-step {
  font-weight: 600;
  color: var(--desk-text-secondary);
}

/* 模型 ID：超长省略，避免挤压同行其它字段 */
.observation-model {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 状态标签：默认成功色，失败 / 中止单独着色 */
.observation-status {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--desk-selected-bg);
}

.observation-status.error {
  color: var(--el-color-danger);
}

.observation-status.aborted {
  color: var(--el-color-warning);
}
</style>
