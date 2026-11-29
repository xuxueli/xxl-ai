<script setup lang="ts">
/*
 * 会话消息列表：分页读取 desk_message，点击查看正文与原始 data。
 * @author xuxueli 2026-11-01
 */
import { computed, ref } from 'vue'
import { api } from '@modules/common/renderer/api'
import { t } from '@modules/common/renderer/i18n'
import { usePagedList } from '@modules/toolPanel/observation/renderer/composables/usePagedList'
import { formatLocaleDateTime } from '@modules/common/renderer/utils/format'
import {
  prettyJson,
  previewOfMessage,
  previewTag
} from '@modules/toolPanel/observation/renderer/utils/observationDisplay'
import type { StoredMessage } from '@modules/chat/shared'

const props = defineProps<{
  /* 当前会话 */
  sessionId: string
  /* 面板是否处于可见激活态：按需加载 + 轮询刷新 */
  active?: boolean
}>()

/* 分页、可见性刷新与轮询统一由 usePagedList 处理 */
const { items, total, page, pageSize, loading, error, changePage } =
  usePagedList<StoredMessage>({
    sessionId: () => props.sessionId,
    active: () => Boolean(props.active),
    fetchPage: (query) => api.observation.messages(query)
  })

/* 预生成摘要：避免模板中重复解析 JSON */
const rows = computed(() =>
  items.value.map((item) => ({ item, preview: previewOfMessage(item) }))
)

/* 详情弹窗 */
const detailVisible = ref(false)
const detail = ref<StoredMessage | null>(null)

/* 打开详情 */
function openDetail(item: StoredMessage): void {
  detail.value = item
  detailVisible.value = true
}
</script>

<template>
  <div class="observation-list">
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
          <span class="observation-role">{{ row.item.role || '—' }}</span>
          <span class="observation-meta">
            {{ t('toolPanel.observation.messageId') }}#{{ row.item.id }}
          </span>
        </div>
        <div class="observation-text" :class="row.preview.kind">
          <span v-if="previewTag(row.preview.kind)" class="observation-tag">
            {{ previewTag(row.preview.kind) }}
          </span>
          <span class="observation-text-body">
            {{ row.preview.text || t('toolPanel.observation.emptyContent') }}
          </span>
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

    <el-dialog
      v-model="detailVisible"
      :title="t('toolPanel.observation.messageDetail')"
      width="720px"
      append-to-body
      class="observation-dialog"
    >
      <div v-if="detail" class="detail-body">
        <div class="detail-meta">
          <span>{{ formatLocaleDateTime(detail.addTime) }}</span>
          <span>{{ detail.role }}</span>
          <span>{{ t('toolPanel.observation.messageId') }}#{{ detail.id }}</span>
        </div>
        <div class="detail-section">
          <div class="detail-label">{{ t('toolPanel.observation.content') }}</div>
          <pre class="detail-pre">{{ detail.content || t('toolPanel.observation.emptyContent') }}</pre>
        </div>
        <div class="detail-section">
          <div class="detail-label">{{ t('toolPanel.observation.raw') }}</div>
          <pre class="detail-pre">{{ prettyJson(detail.data) }}</pre>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
@use './observationList.scss';

/* 角色标签：单个列表专用，其余行样式复用 observationList */
.observation-role {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--desk-selected-bg);
  color: var(--desk-text-secondary);
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 60vh;
  overflow-y: auto;
}

.detail-meta {
  display: flex;
  gap: 12px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.detail-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.detail-label {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
}

.detail-pre {
  margin: 0;
  padding: 10px;
  max-height: 40vh;
  overflow: auto;
  border-radius: 8px;
  background: var(--desk-panel-bg);
  font-family: var(--desk-font-mono, monospace);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
