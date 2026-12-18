<script setup lang="ts">
/*
 * Agent 编辑抽屉：标识 / 名称 / 描述 / 指令 / 知识库 / SKILL / MCP / 内置工具。
 * @author xuxueli 2026-11-07
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAgentStore } from '@modules/plugin/agent/renderer/store'
import { useMcpStore } from '@modules/plugin/mcp/renderer'
import { useSkillStore } from '@modules/plugin/skill/renderer'
import { useKnowledgeStore } from '@modules/plugin/knowledge/renderer'
import { BUILTIN_TOOL_CATEGORIES, type BuiltinToolCategoryKey } from '@modules/plugin/tool/renderer'
import { ipcErrorMessage } from '@modules/common/renderer/utils/ipcError'
import { t } from '@modules/common/renderer/i18n'
import {
  AGENT_AVATAR_PRESETS,
  AGENT_DESCRIPTION_MAX_CHARS,
  AGENT_INSTRUCTION_MAX_CHARS,
  AGENT_NAME_MAX_CHARS,
  DEFAULT_AGENT_AVATAR,
  DEFAULT_AGENT_TOOLS,
  EMPTY_AGENT_TOOLS,
  type AgentDTO,
  type AgentAvatarPreset,
  type AgentToolSwitches
} from '@modules/plugin/agent/shared'
import AgentAvatar from '@modules/plugin/agent/renderer/components/AgentAvatar.vue'

const visible = defineModel<boolean>('visible', { default: false })
const props = defineProps<{
  /* 编辑中的 Agent（空即新建） */
  draft?: AgentDTO | null
}>()
const emit = defineEmits<{ saved: [agent: AgentDTO] }>()

const agentStore = useAgentStore()
const skillStore = useSkillStore()
const mcpStore = useMcpStore()
const knowledgeStore = useKnowledgeStore()

/* 表单状态 */
const form = ref({
  id: 0,
  name: '',
  description: '',
  avatar: DEFAULT_AGENT_AVATAR,
  systemPrompt: '',
  skillIds: [] as string[],
  mcpIds: [] as number[],
  kbIds: [] as number[],
  tools: { ...EMPTY_AGENT_TOOLS } as AgentToolSwitches
})
const saving = ref(false)
/* 当前点击过的预设：表单打开时默认不选中任何预设 */
const selectedPresetId = ref('')

/* 抽屉标题 */
const title = computed(() => (form.value.id ? t('agent.editTitle') : t('agent.newTitle')))

/* 按草稿重置表单；新建时输入框全部为空，SKILL / MCP / 内置工具均未选中 */
function resetForm(): void {
  const draft = props.draft
  const avatar = draft?.avatar ?? DEFAULT_AGENT_AVATAR
  selectedPresetId.value = ''
  form.value = {
    id: draft?.id ?? 0,
    name: draft?.name ?? '',
    description: draft?.description ?? '',
    avatar,
    systemPrompt: draft?.systemPrompt ?? '',
    skillIds: [...(draft?.skillIds ?? [])],
    mcpIds: [...(draft?.mcpIds ?? [])],
    kbIds: [...(draft?.kbIds ?? [])],
    tools: { ...(draft?.tools ?? EMPTY_AGENT_TOOLS) }
  }
}

/* 预设 Agent：按预设填充名称 / 描述 / 指令与工具；SKILL / MCP 清空 */
function applyAgentPreset(preset: AgentAvatarPreset): void {
  selectedPresetId.value = preset.id
  form.value.avatar = preset.id
  form.value.skillIds = []
  form.value.mcpIds = []
  form.value.kbIds = []
  if (!preset.preset) {
    form.value.name = ''
    form.value.description = ''
    form.value.systemPrompt = ''
    form.value.tools = { ...EMPTY_AGENT_TOOLS }
    return
  }
  form.value.name = t(preset.labelKey)
  form.value.description = t(preset.preset.descriptionKey)
  form.value.systemPrompt = preset.preset.promptKey ? t(preset.preset.promptKey) : ''
  form.value.tools = { ...(preset.preset.tools ?? DEFAULT_AGENT_TOOLS) }
}

/* 内置工具：分类开关映射为多选值 */
const toolKeys = computed<BuiltinToolCategoryKey[]>({
  get: () => BUILTIN_TOOL_CATEGORIES.filter((category) => form.value.tools[category.key]).map((category) => category.key),
  set: (keys) => {
    const tools = { ...EMPTY_AGENT_TOOLS }
    for (const key of keys) {
      tools[key] = true
    }
    form.value.tools = tools
  }
})

/* 保存 */
async function onSave(): Promise<void> {
  if (!form.value.name.trim()) {
    ElMessage.warning(t('agent.nameRequired'))
    return
  }
  saving.value = true
  try {
    const saved = await agentStore.saveAgent({
      id: form.value.id || undefined,
      name: form.value.name,
      description: form.value.description,
      avatar: form.value.avatar,
      systemPrompt: form.value.systemPrompt,
      skillIds: form.value.skillIds,
      mcpIds: form.value.mcpIds,
      kbIds: form.value.kbIds,
      tools: form.value.tools
    })
    ElMessage.success(t('common.saved'))
    visible.value = false
    emit('saved', saved)
  } catch (error) {
    ElMessage.error(ipcErrorMessage(error))
  } finally {
    saving.value = false
  }
}

/* 打开时重置表单并确保依赖列表已加载 */
watch([visible, () => props.draft], ([opened]) => {
  if (!opened) {
    return
  }
  resetForm()
  if (!skillStore.loaded) {
    void skillStore.loadSkills()
  }
  if (!mcpStore.loaded) {
    void mcpStore.loadServers()
  }
  if (!knowledgeStore.loaded) {
    void knowledgeStore.loadBases()
  }
})
</script>

<template>
  <el-drawer v-model="visible" :title="title" size="720px" class="agent-drawer" append-to-body>
    <div class="agent-form">
      <!-- 预设 Agent：点击一键完善下方整套配置 -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.presetSection') }}</div>
        <div class="preset-grid">
          <button
            v-for="preset in AGENT_AVATAR_PRESETS"
            :key="preset.id"
            type="button"
            class="preset-option"
            :class="{ active: selectedPresetId === preset.id }"
            @click="applyAgentPreset(preset)"
          >
            <AgentAvatar :avatar="preset.id" :size="22" :show-title="false" />
            <span class="preset-label">{{ t(preset.labelKey) }}</span>
          </button>
        </div>
      </section>

      <!-- 基本信息 -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.basicTitle') }}</div>
        <el-form label-position="top">
          <el-form-item :label="t('agent.name')" required>
            <el-input
              v-model="form.name"
              :maxlength="AGENT_NAME_MAX_CHARS"
              show-word-limit
              :placeholder="t('agent.namePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('agent.description')">
            <el-input
              v-model="form.description"
              type="textarea"
              :rows="2"
              :maxlength="AGENT_DESCRIPTION_MAX_CHARS"
              :placeholder="t('agent.descriptionPlaceholder')"
            />
          </el-form-item>
        </el-form>
      </section>

      <!-- 指令 + 标识：标识在指令下方，仅图标，点击带出默认指令 -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.instructionsTitle') }}</div>
        <el-input
          v-model="form.systemPrompt"
          type="textarea"
          :rows="5"
          :maxlength="AGENT_INSTRUCTION_MAX_CHARS"
          show-word-limit
          :placeholder="t('agent.instructionsPlaceholder')"
        />
      </section>

      <!-- 知识库 -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.kbLabel') }}</div>
        <div class="section-tip">{{ t('agent.kbTip') }}</div>
        <el-select
          v-model="form.kbIds"
          multiple
          filterable
          fit-input-width
          popper-class="agent-select-popper"
          :placeholder="t('agent.kbPlaceholder')"
          style="width: 100%"
        >
          <el-option
            v-for="item in knowledgeStore.bases"
            :key="item.id"
            :label="item.name"
            :value="item.id"
          >
            <div class="select-option-name">{{ item.name }}</div>
            <div class="select-option-desc">{{ item.description }}</div>
          </el-option>
        </el-select>
      </section>

      <!-- SKILL -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.skillLabel') }}</div>
        <div class="section-tip">{{ t('agent.skillTip') }}</div>
        <el-select
          v-model="form.skillIds"
          multiple
          filterable
          fit-input-width
          popper-class="agent-select-popper"
          :placeholder="t('agent.skillPlaceholder')"
          style="width: 100%"
        >
          <el-option
            v-for="item in skillStore.skills"
            :key="item.id"
            :label="item.name"
            :value="item.id"
          >
            <div class="select-option-name">{{ item.name }}</div>
            <div class="select-option-desc">{{ item.description }}</div>
          </el-option>
        </el-select>
      </section>

      <!-- MCP -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.mcpLabel') }}</div>
        <div class="section-tip">{{ t('agent.mcpTip') }}</div>
        <el-select
          v-model="form.mcpIds"
          multiple
          filterable
          fit-input-width
          popper-class="agent-select-popper"
          :placeholder="t('agent.mcpPlaceholder')"
          style="width: 100%"
        >
          <el-option
            v-for="item in mcpStore.servers"
            :key="item.id"
            :label="item.name"
            :value="item.id"
          >
            <div class="select-option-name">{{ item.name }}</div>
            <div class="select-option-desc">{{ item.remark }}</div>
          </el-option>
        </el-select>
      </section>

      <!-- 内置工具 -->
      <section class="form-section">
        <div class="section-title">{{ t('agent.toolsLabel') }}</div>
        <div class="section-tip">{{ t('agent.toolsTip') }}</div>
        <el-select
          v-model="toolKeys"
          multiple
          fit-input-width
          popper-class="agent-select-popper"
          :placeholder="t('agent.toolsPlaceholder')"
          style="width: 100%"
        >
          <el-option
            v-for="category in BUILTIN_TOOL_CATEGORIES"
            :key="category.key"
            :label="t(category.titleKey)"
            :value="category.key"
          >
            <div class="select-option-name">{{ t(category.titleKey) }}</div>
            <div class="select-option-desc">{{ t(category.descriptionKey) }}</div>
          </el-option>
        </el-select>
      </section>
    </div>

    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="onSave">
        {{ t('common.save') }}
      </el-button>
    </template>
  </el-drawer>
</template>

<style scoped lang="scss">
.agent-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 12px;
  overflow-x: hidden;
  font-size: var(--desk-font-base);
}

/* 抽屉正文禁止横向滚动：超长内容用省略号与悬浮提示表达 */
:global(.agent-drawer .el-drawer__body) {
  overflow-x: hidden;
}

.preset-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.preset-option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px 6px 6px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-sm);
  cursor: pointer;
  transition:
    border-color var(--desk-motion-fast) ease,
    background var(--desk-motion-fast) ease;
}

.preset-option:hover {
  background: var(--desk-primary-soft);
}

.preset-option.active {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.preset-label {
  white-space: nowrap;
}

.form-section {
  padding: 14px 0;
  border-bottom: 1px solid var(--desk-border);
}

/* 首个分组不再叠加顶部内边距：抽屉标题与正文间距由全局统一控制 */
.form-section:first-child {
  padding-top: 0;
}

.form-section:last-child {
  border-bottom: none;
}

.section-title {
  margin-bottom: 10px;
  font-size: var(--desk-font-md);
  font-weight: 600;
  color: var(--desk-text);
}

.section-tip {
  margin: -4px 0 10px;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
}

/* 下拉选项：跟随输入框宽度，名称 / 描述单行截断 */
:global(.agent-select-popper .el-select-dropdown__item) {
  height: auto;
  padding: 8px 12px;
  overflow: hidden;
  line-height: 1.4;
}

:global(.agent-select-popper .select-option-name) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--desk-text);
}

:global(.agent-select-popper .select-option-desc) {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--desk-font-xs);
  color: var(--desk-text-tertiary);
  line-height: 1.4;
}
</style>
