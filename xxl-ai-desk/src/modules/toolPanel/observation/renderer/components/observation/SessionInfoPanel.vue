<script setup lang="ts">
/*
 * 会话信息：按区域只读展示会话设置、会话统计、Token 用量与上下文已用。
 *   - 采用「分区标题 + 标签 / 数值行」的常规信息面板布局，不使用卡片嵌套；
 *   - 数据取当前会话属性与对话状态派生值，不复制统计逻辑。
 * @author xuxueli 2026-11-29
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { api } from '@modules/common/renderer/api'
import { MarkdownBlock } from '@modules/common/renderer/components'
import { RESOURCE_PERMISSION_LABEL_KEYS, REASONING_LABEL_KEYS } from '@modules/common/renderer/utils/sessionOptions'
import { STATUS_LABEL_KEYS, useChatStore } from '@modules/chat/renderer'
import {
  formatLargeTokens,
  formatLocaleDateTime,
  formatLongDuration,
  formatTokenCount
} from '@modules/common/renderer/utils/format'
import { useProviderStore } from '@modules/settings/provider/renderer'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useAgentStore } from '@modules/plugin/agent/renderer'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { resolveSessionCollaborationMode, SESSION_SUMMARY_MAX_CHARS, type SessionTriggerType } from '@modules/chat/shared'
import type { SessionSummaryDTO } from '@modules/toolPanel/observation/shared'

/* 信息行：各区域共用同一结构 */
interface InfoRow {
  key: string
  label: string
  value: string
  /* 悬浮提示：展示完整数值 */
  title?: string
}

/* 触发来源文案键 */
const TRIGGER_LABEL_KEYS: Record<SessionTriggerType, string> = {
  manual: 'toolPanel.observation.triggerManual',
  schedule: 'toolPanel.observation.triggerSchedule',
  resume: 'toolPanel.observation.triggerResume'
}

const chat = useChatStore()
const provider = useProviderStore()
const project = useProjectStore()
const agent = useAgentStore()
const settings = useSettingsStore()

const props = defineProps<{
  /* 当前会话 */
  sessionId: string
  /* 面板是否处于可见激活态：按需加载会话摘要 */
  active?: boolean
}>()

/* 会话设置：项目、Agent、模型与会话属性 */
const settingRows = computed<InfoRow[]>(() => {
  const session = chat.currentSession
  if (!session) {
    return []
  }
  /* 供应商与输入框一致：会话未绑定时回退新建会话默认值 */
  const providerId = session.providerId || settings.settings.sessionDefaults.providerId
  const providerName = provider.providers.find((item) => item.id === providerId)?.name || '—'
  const projectName = project.projects.find((item) => item.id === session.projectId)?.name || '—'
  const agentName = agent.agents.find((item) => item.id === session.agentId)?.name || '—'
  const collaborationMode = resolveSessionCollaborationMode(session)
  return [
    {
      key: 'project',
      label: t('toolPanel.observation.project'),
      value: projectName
    },
    {
      key: 'agent',
      label: t('toolPanel.observation.agent'),
      value: agentName
    },
    {
      key: 'trigger',
      label: t('toolPanel.observation.trigger'),
      value: t(TRIGGER_LABEL_KEYS[session.triggerType])
    },
    {
      key: 'collaborationMode',
      label: t('toolPanel.observation.collaborationMode'),
      value: t(collaborationMode === 'ask-user' ? 'chat.collaborationAskUser' : 'chat.collaborationAutonomous')
    },
    {
      key: 'resourcePermission',
      label: t('toolPanel.observation.resourcePermission'),
      value: t(RESOURCE_PERMISSION_LABEL_KEYS[session.resourcePermission])
    },
    {
      key: 'provider',
      label: t('toolPanel.observation.provider'),
      value: providerName
    },
    {
      key: 'model',
      label: t('toolPanel.observation.model'),
      value: session.modelId || '—'
    },
    {
      key: 'reasoning',
      label: t('toolPanel.observation.reasoning'),
      value: t(REASONING_LABEL_KEYS[session.reasoningLevel])
    },
    {
      key: 'status',
      label: t('toolPanel.observation.status'),
      value: t(STATUS_LABEL_KEYS[session.status])
    },
    {
      key: 'createdAt',
      label: t('toolPanel.observation.createdAt'),
      value: formatLocaleDateTime(session.addTime)
    }
  ]
})

/* 会话统计：轮次 / 步数 / 耗时 / 速度 */
const statsRows = computed<InfoRow[]>(() => {
  const metrics = chat.sessionMetrics
  if (!metrics) {
    return []
  }
  return [
    { key: 'turns', label: t('chat.sessionStats.turns'), value: String(metrics.turns) },
    { key: 'steps', label: t('chat.sessionStats.steps'), value: String(metrics.steps) },
    {
      key: 'modelTime',
      label: t('chat.sessionStats.modelTime'),
      value: formatLongDuration(metrics.modelMs)
    },
    {
      key: 'toolTime',
      label: t('chat.sessionStats.toolTime'),
      value: formatLongDuration(metrics.toolMs)
    },
    {
      key: 'tps',
      label: t('chat.sessionStats.tps'),
      value: metrics.tps > 0 ? t('chat.sessionStats.tpsValue', [metrics.tps]) : '—'
    }
  ]
})

/* Token 用量：总量 / 输入 / 缓存 / 输出 / 命中率 */
const tokenRows = computed<InfoRow[]>(() => {
  const usage = chat.tokenUsage
  if (!usage) {
    return []
  }
  const unit = t('chat.tokenUsage.unit')
  const full = (value: number): string =>
    `${formatTokenCount(value, settings.settings.language)}${unit}`
  return [
    {
      key: 'total',
      label: t('chat.tokenUsage.total'),
      value: `${formatLargeTokens(usage.total)}${unit}`,
      title: full(usage.total)
    },
    {
      key: 'input',
      label: t('chat.tokenUsage.uncachedInput'),
      value: `${formatLargeTokens(usage.input)}${unit}`,
      title: full(usage.input)
    },
    {
      key: 'cacheRead',
      label: t('chat.tokenUsage.cacheRead'),
      value: `${formatLargeTokens(usage.cacheRead)}${unit}`,
      title: full(usage.cacheRead)
    },
    {
      key: 'output',
      label: t('chat.tokenUsage.output'),
      value: `${formatLargeTokens(usage.output)}${unit}`,
      title: full(usage.output)
    },
    {
      key: 'cacheHit',
      label: t('chat.tokenUsage.cacheHit'),
      value: usage.cacheHit === null ? '—' : `${usage.cacheHit}%`
    }
  ]
})

/* 上下文已用：已用 / 窗口与分项估算 */
const contextRows = computed<InfoRow[]>(() => {
  const usage = chat.contextUsage
  if (!usage) {
    return []
  }
  const approx = (value: number): string => `~${formatLargeTokens(value)}`
  const rows: InfoRow[] = [
    {
      key: 'used',
      label: t('chat.contextUsage.used'),
      value: approx(usage.used),
      title: `${formatTokenCount(usage.used, settings.settings.language)}${t('chat.tokenUsage.unit')}`
    },
    {
      key: 'window',
      label: t('chat.contextUsage.window'),
      value:
        usage.window === null
          ? '—'
          : formatLargeTokens(usage.window),
      title:
        usage.window === null
          ? ''
          : `${formatTokenCount(usage.window, settings.settings.language)}${t('chat.tokenUsage.unit')}`
    }
  ]
  if (usage.breakdown) {
    rows.push(
      {
        key: 'system',
        label: t('chat.contextUsage.systemPrompt'),
        value: approx(usage.breakdown.systemTokens)
      },
      {
        key: 'tools',
        label: t('chat.contextUsage.toolDefinitions'),
        value: approx(usage.breakdown.toolTokens)
      },
      {
        key: 'messages',
        label: t('chat.contextUsage.messages'),
        value: approx(usage.breakdown.messageTokens)
      }
    )
  }
  return rows
})

/* 上下文占用百分比：窗口未知返回 null */
const contextPercent = computed<number | null>(() => {
  const usage = chat.contextUsage
  if (!usage || !usage.window) {
    return null
  }
  return Math.min(100, Math.max(0, (usage.used / usage.window) * 100))
})

/* 上下文占用分级：90% 以上危险，70% 以上警告 */
const contextTone = computed(() => {
  const percent = contextPercent.value
  if (percent === null) {
    return 'normal'
  }
  if (percent >= 90) {
    return 'danger'
  }
  return percent >= 70 ? 'warning' : 'normal'
})

/* 会话摘要：正文、游标与后续轮次 */
const summary = ref<SessionSummaryDTO | null>(null)
/* 右侧抽屉：查看 / 编辑 */
const drawerVisible = ref(false)
const editing = ref(false)
const draft = ref('')
const saving = ref(false)
let summaryTimer: ReturnType<typeof setInterval> | undefined

/* 摘要属性行：按「边界 → 新鲜度 → 时间 → 规模」排列 */
const summaryRows = computed<InfoRow[]>(() => {
  const item = summary.value
  if (!item) {
    return []
  }
  return [
    {
      key: 'covered',
      label: t('toolPanel.observation.summaryCovered'),
      value: item.lastMessageId ? `#${item.lastMessageId}` : '—'
    },
    {
      key: 'turnsAfter',
      label: t('toolPanel.observation.summaryTurnsAfter'),
      value: t('toolPanel.observation.summaryTurns', [item.turnsAfter])
    },
    {
      key: 'updatedAt',
      label: t('toolPanel.observation.summaryUpdatedAt'),
      value: item.updateTime ? formatLocaleDateTime(item.updateTime) : '—'
    },
    {
      key: 'length',
      label: t('toolPanel.observation.summaryLength'),
      value: item.content ? t('toolPanel.observation.summaryChars', [item.content.length]) : '—'
    }
  ]
})

/* 是否有可折叠的摘要正文 */
const hasSummary = computed(() => Boolean(summary.value?.content))

/* 读取会话摘要：轮次结束后摘要可能异步更新，会话观测面板展示时轮询刷新 */
async function loadSummary(): Promise<void> {
  if (!props.active || editing.value) {
    return
  }
  try {
    summary.value = await api.observation.summary(Number(props.sessionId) || 0)
  } catch {
    summary.value = null
  }
}

/* 进入摘要编辑 */
function openEdit(): void {
  draft.value = summary.value?.content ?? ''
  editing.value = true
  drawerVisible.value = true
}

/* 查看摘要 */
function openView(): void {
  editing.value = false
  drawerVisible.value = true
}

/* 关闭抽屉 */
function closeDrawer(): void {
  drawerVisible.value = false
  editing.value = false
  draft.value = ''
}

/* 取消摘要编辑 */
function cancelEdit(): void {
  closeDrawer()
}

/* 保存摘要 */
async function saveEdit(): Promise<void> {
  saving.value = true
  try {
    summary.value = await api.observation.saveSummary(
      Number(props.sessionId) || 0,
      draft.value
    )
    closeDrawer()
    ElMessage.success(t('common.saved'))
  } catch (cause) {
    ElMessage.error((cause as Error).message)
  } finally {
    saving.value = false
  }
}

function stopSummaryPolling(): void {
  if (summaryTimer) {
    clearInterval(summaryTimer)
    summaryTimer = undefined
  }
}

function startSummaryPolling(): void {
  stopSummaryPolling()
  summaryTimer = setInterval(() => {
    void loadSummary()
  }, 3000)
}

/* 切换会话：收起摘要正文并刷新 */
watch(
  () => props.sessionId,
  () => {
    closeDrawer()
    summary.value = null
    if (props.active) {
      void loadSummary()
    }
  }
)

/* 会话观测面板展示时立即刷新并轮询；隐藏时停止 */
watch(
  () => props.active,
  (active) => {
    if (active) {
      void loadSummary()
      startSummaryPolling()
    } else {
      closeDrawer()
      stopSummaryPolling()
    }
  },
  { immediate: true }
)

onBeforeUnmount(stopSummaryPolling)
</script>

<template>
  <div class="session-info">
    <template v-if="chat.currentSession">
      <!-- 会话设置 -->
      <section class="info-section">
        <div class="section-title">{{ t('toolPanel.observation.settings') }}</div>
        <div class="field-grid">
          <div v-for="row in settingRows" :key="row.key" class="field">
            <span class="field-label">{{ row.label }}</span>
            <span class="field-value" :title="row.value">{{ row.value }}</span>
          </div>
        </div>
      </section>

      <!-- 会话统计 -->
      <section class="info-section">
        <div class="section-title">{{ t('chat.sessionStats.title') }}</div>
        <div v-if="statsRows.length" class="field-grid">
          <div v-for="row in statsRows" :key="row.key" class="field">
            <span class="field-label">{{ row.label }}</span>
            <span class="field-value" :title="row.title ?? row.value">{{ row.value }}</span>
          </div>
        </div>
        <div v-else class="info-empty">{{ t('common.empty') }}</div>
      </section>

      <!-- Token 用量 -->
      <section class="info-section">
        <div class="section-title">{{ t('chat.tokenUsage.title') }}</div>
        <div v-if="tokenRows.length" class="field-grid">
          <div v-for="row in tokenRows" :key="row.key" class="field">
            <span class="field-label">{{ row.label }}</span>
            <span class="field-value" :title="row.title ?? row.value">{{ row.value }}</span>
          </div>
        </div>
        <div v-else class="info-empty">{{ t('common.empty') }}</div>
      </section>

      <!-- 上下文已用 -->
      <section class="info-section">
        <div class="section-title">
          <span>{{ t('chat.contextUsage.title') }}</span>
          <span
            v-if="contextPercent !== null"
            class="section-meta"
            :class="contextTone"
          >
            {{ contextPercent.toFixed(0) }}%
          </span>
        </div>
        <template v-if="contextRows.length">
          <div v-if="contextPercent !== null" class="context-bar">
            <div
              v-if="contextPercent > 0"
              class="context-bar-fill"
              :class="contextTone"
              :style="{ width: `${contextPercent}%` }"
            />
          </div>
          <div class="field-grid">
            <div v-for="row in contextRows" :key="row.key" class="field">
              <span class="field-label">{{ row.label }}</span>
              <span class="field-value" :title="row.value">{{ row.value }}</span>
            </div>
          </div>
        </template>
        <div v-else class="info-empty">{{ t('common.empty') }}</div>
      </section>

      <!-- 会话摘要 -->
      <section class="info-section">
        <div class="section-title">
          <span>{{ t('toolPanel.observation.summary') }}</span>
          <div class="section-actions">
            <button
              type="button"
              class="section-action"
              :disabled="!hasSummary"
              @click="openView"
            >
              <el-icon><View /></el-icon>
              <span>{{ t('toolPanel.observation.summaryView') }}</span>
            </button>
            <button type="button" class="section-action" @click="openEdit">
              <el-icon><EditPen /></el-icon>
              <span>{{ t('common.edit') }}</span>
            </button>
          </div>
        </div>
        <template v-if="hasSummary">
          <div class="field-grid">
            <div v-for="row in summaryRows" :key="row.key" class="field">
              <span class="field-label">{{ row.label }}</span>
              <span class="field-value" :title="row.value">{{ row.value }}</span>
            </div>
          </div>
        </template>
        <div v-else class="info-empty">{{ t('toolPanel.observation.summaryEmpty') }}</div>
      </section>
    </template>
    <div v-else class="info-empty">{{ t('toolPanel.observation.noSession') }}</div>

    <!-- 摘要抽屉：查看 / 编辑 -->
    <el-drawer
      v-model="drawerVisible"
      class="summary-drawer"
      :title="t('toolPanel.observation.summary')"
      size="640px"
      append-to-body
    >
      <MarkdownBlock v-if="!editing" :content="summary?.content || ''" class="summary-view" />
      <el-input
        v-else
        v-model="draft"
        class="summary-editor"
        type="textarea"
        :rows="20"
        :maxlength="SESSION_SUMMARY_MAX_CHARS"
        show-word-limit
      />
      <template #footer>
        <el-button v-if="!editing" @click="closeDrawer">{{ t('common.close') }}</el-button>
        <template v-else>
          <el-button @click="cancelEdit">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" :loading="saving" @click="saveEdit">
            {{ t('common.save') }}
          </el-button>
        </template>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
/* 信息区：分区留白 + 细分隔线建立层次，不使用嵌套卡片 */
.session-info {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px 18px;
  /* 容器查询：按面板实际宽度统一各分区的列数 */
  container-type: inline-size;
}

/* 分区之间用细分隔线隔离，避免整块空白 */
.info-section + .info-section {
  padding-top: 16px;
  border-top: 1px solid var(--desk-border-soft);
}

/* 分区标题：与设置页分组标题同字号，颜色收敛为次级色，避免压过数值 */
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.01em;
}

/* 上下文占用百分比：贴着标题右侧，不再占用独立行 */
.section-meta {
  margin-left: auto;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

/* 分区标题右侧操作 */
.section-actions {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.section-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-weight: 400;
  cursor: pointer;
}

.section-action:disabled {
  opacity: 0.5;
  cursor: default;
}

.section-action:hover:not(:disabled) {
  color: var(--desk-text);
}

.section-meta.warning {
  color: var(--desk-warning);
}

.section-meta.danger {
  color: var(--desk-danger);
}

/* 字段网格：所有分区固定同一列数，避免不同分区列数不一致 */
.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 18px;
  row-gap: 12px;
}

@container (min-width: 440px) {
  .field-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container (min-width: 680px) {
  .field-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

/* 单个字段：标签在上、数值在下，同一列宽内不牺牲可读性 */
.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  line-height: 1.5;
}

.field-label {
  overflow: hidden;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-weight: 400;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 数值与列表正文一致：13px / 400，靠颜色而非字重区分标签 */
.field-value {
  overflow: hidden;
  color: var(--desk-text);
  font-size: var(--desk-font-sm);
  font-weight: 400;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 上下文进度：细轨道，仅在窗口已知时展示 */
.context-bar {
  height: 4px;
  margin-bottom: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--desk-border-soft);
}

.context-bar-fill {
  height: 100%;
  border-radius: inherit;
  transition: width 0.2s ease;
}

.context-bar-fill.normal {
  background: var(--desk-primary);
}

.context-bar-fill.warning {
  background: var(--desk-warning);
}

.context-bar-fill.danger {
  background: var(--desk-danger);
}

/* 摘要抽屉：查看 / 编辑，与长期记忆保持一致 */
.summary-view {
  flex: 1;
  min-height: 0;
  overflow: auto;
  font-size: var(--desk-font-base);
}

:global(.summary-drawer .el-drawer__header) {
  margin-bottom: 8px;
  padding-bottom: 0;
}

/* 正文改为纵向 flex：查看区 / 编辑区自行占满剩余高度，避免双滚动 */
:global(.summary-drawer .el-drawer__body) {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-top: 12px;
}

/* 编辑区撑满抽屉正文高度，避免输入框偏矮 */
.summary-editor {
  flex: 1;
  width: 100%;
  min-height: 0;
}

.summary-editor :deep(.el-textarea__inner) {
  height: 100%;
  min-height: 0;
  resize: none;
}

:global(.summary-drawer) {
  --el-font-size-base: var(--desk-font-base);
  max-width: calc(100vw - 44px);
}

.info-empty {
  padding: 4px 0;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
}
</style>
