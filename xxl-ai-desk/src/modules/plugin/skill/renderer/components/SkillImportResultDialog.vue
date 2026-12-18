<script setup lang="ts">
/*
 * SKILL 导入结果弹框：汇总成功 / 跳过数量，并逐条展示已导入技能与失败原因。
 * @author xuxueli 2026-11-29
 */
import { computed } from 'vue'
import { t } from '@modules/common/renderer/i18n'
import type { SkillImportResult } from '@modules/plugin/skill/shared'

const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{ result: SkillImportResult | null }>()

const imported = computed(() => props.result?.imported ?? [])
const failed = computed(() => props.result?.failed ?? [])
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="t('plugin.skillCenter.importResultTitle')"
    width="460px"
    align-center
    append-to-body
    :close-on-click-modal="false"
  >
    <div class="import-summary">
      <div class="summary-cell">
        <span class="summary-count" :class="imported.length ? 'success' : 'muted'">{{ imported.length }}</span>
        <span class="summary-label">{{ t('plugin.skillCenter.importStatSuccess') }}</span>
      </div>
      <div class="summary-cell">
        <span class="summary-count" :class="failed.length ? 'danger' : 'muted'">{{ failed.length }}</span>
        <span class="summary-label">{{ t('plugin.skillCenter.importStatSkipped') }}</span>
      </div>
    </div>

    <div v-if="imported.length" class="import-section">
      <div class="section-title">{{ t('plugin.skillCenter.importedSection') }}</div>
      <div class="import-list">
        <div v-for="item in imported" :key="item.id" class="import-row success">
          <el-icon class="row-icon success"><CircleCheckFilled /></el-icon>
          <div class="row-main">
            <div class="row-name">{{ item.name }}</div>
            <div class="row-meta">/{{ item.id }}</div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="failed.length" class="import-section">
      <div class="section-title">{{ t('plugin.skillCenter.failedSection') }}</div>
      <div class="import-list">
        <div v-for="(item, index) in failed" :key="`${item.name}-${index}`" class="import-row failed">
          <el-icon class="row-icon failed"><CircleCloseFilled /></el-icon>
          <div class="row-main">
            <div class="row-name">{{ item.name }}</div>
            <div class="row-reason">{{ item.reason }}</div>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button type="primary" @click="visible = false">{{ t('common.confirm') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.import-summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.summary-cell {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid var(--desk-border-soft);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
}

.summary-count {
  font-size: var(--desk-font-xl);
  font-weight: 600;
  line-height: 1;
}

.summary-count.success {
  color: var(--desk-success);
}

.summary-count.danger {
  color: var(--desk-danger);
}

.summary-count.muted {
  color: var(--desk-text-tertiary);
}

.summary-label {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-secondary);
}

.import-section {
  margin-top: 16px;
}

.section-title {
  margin-bottom: 6px;
  font-size: var(--desk-font-xs);
  font-weight: 600;
  color: var(--desk-text-tertiary);
}

.import-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 220px;
  padding-right: 4px;
  overflow-y: auto;
}

.import-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--desk-radius-sm);
}

.import-row.success {
  background: color-mix(in srgb, var(--desk-success) 8%, transparent);
}

.import-row.failed {
  background: color-mix(in srgb, var(--desk-danger) 8%, transparent);
}

.row-icon {
  flex-shrink: 0;
  margin-top: 2px;
  font-size: var(--desk-font-md);
}

.row-icon.success {
  color: var(--desk-success);
}

.row-icon.failed {
  color: var(--desk-danger);
}

.row-main {
  flex: 1;
  min-width: 0;
}

.row-name {
  font-size: var(--desk-font-sm);
  color: var(--desk-text);
  word-break: break-all;
}

.row-meta {
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

.row-reason {
  margin-top: 2px;
  font-size: var(--desk-font-xs);
  line-height: 1.6;
  color: var(--desk-text-secondary);
  word-break: break-word;
}
</style>
