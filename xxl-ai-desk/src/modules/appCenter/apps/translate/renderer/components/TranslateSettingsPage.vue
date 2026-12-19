<script setup lang="ts">
/*
 * 翻译设置页：模型、默认语言与风格、输出偏好、补充要求与术语表。
 * @author xuxueli 2026-12-19
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@modules/common/renderer/api'
import { PageHeading } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import { isSessionModel } from '@modules/common/shared/model'
import type { ProviderDTO } from '@modules/settings/provider/shared'
import {
  AUTO_LANGUAGE,
  TRANSLATE_CUSTOM_INSTRUCTION_MAX_CHARS,
  TRANSLATE_GLOSSARY_MAX_CHARS,
  TRANSLATE_LANGUAGES,
  TRANSLATE_STYLES,
  type TranslateSettings
} from '../../shared'
import { useTranslateStore } from '../store'

const store = useTranslateStore()
const providers = ref<ProviderDTO[]>([])
const saving = ref(false)

/* 设置表单 */
const form = reactive<TranslateSettings>({
  providerId: 0,
  modelId: '',
  sourceLang: AUTO_LANGUAGE,
  targetLang: 'zh-CN',
  style: 'general',
  preserveFormat: true,
  stream: true,
  autoCopy: false,
  customInstruction: '',
  glossary: ''
})

/* 源 / 目标语言选项 */
const sourceLanguages = computed(() => [
  AUTO_LANGUAGE,
  ...TRANSLATE_LANGUAGES.map((language) => language.code)
])
const targetLanguages = computed(() => TRANSLATE_LANGUAGES.map((language) => language.code))

/* 只保留启用且包含会话模型的供应商 */
const sessionProviders = computed(() =>
  providers.value.filter(
    (provider) => provider.enabled && provider.models.some((model) => isSessionModel(model))
  )
)

/* 当前供应商下的会话模型 */
const providerModels = computed(() => {
  if (!form.providerId) {
    return []
  }
  return (
    providers.value
      .find((provider) => provider.id === form.providerId)
      ?.models.filter((model) => isSessionModel(model)) ?? []
  )
})

/* 表单是否相对已保存设置发生变化 */
const dirty = computed(() => {
  const saved = store.settings
  if (!saved) {
    return false
  }
  return (
    form.providerId !== saved.providerId ||
    form.modelId !== saved.modelId ||
    form.sourceLang !== saved.sourceLang ||
    form.targetLang !== saved.targetLang ||
    form.style !== saved.style ||
    form.preserveFormat !== saved.preserveFormat ||
    form.stream !== saved.stream ||
    form.autoCopy !== saved.autoCopy ||
    form.customInstruction !== saved.customInstruction ||
    form.glossary !== saved.glossary
  )
})

/* 用已保存设置回填表单 */
function fill(saved: TranslateSettings): void {
  form.providerId = saved.providerId
  form.modelId = saved.modelId
  form.sourceLang = saved.sourceLang
  form.targetLang = saved.targetLang
  form.style = saved.style
  form.preserveFormat = saved.preserveFormat
  form.stream = saved.stream
  form.autoCopy = saved.autoCopy
  form.customInstruction = saved.customInstruction
  form.glossary = saved.glossary
}

/* 切换供应商时重置模型，避免残留不匹配模型 */
function onProviderChange(): void {
  const exists = providerModels.value.some((model) => model.id === form.modelId)
  if (!exists) {
    form.modelId = ''
  }
}

/* 保存设置 */
async function save(): Promise<void> {
  if (form.providerId && !form.modelId) {
    ElMessage.warning(t('translate.settings.chooseModel'))
    return
  }
  saving.value = true
  try {
    const saved = await store.saveSettings({ ...form })
    fill(saved)
    ElMessage.success(t('translate.settings.saved'))
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    saving.value = false
  }
}

watch(
  () => store.settings,
  (saved) => {
    if (saved) {
      fill(saved)
    }
  },
  { immediate: true }
)

onMounted(async () => {
  try {
    providers.value = await api.provider.list()
  } catch {
    providers.value = []
  }
})
</script>

<template>
  <section class="translate-settings">
    <PageHeading
      :title="t('translate.settings.title')"
      :description="t('translate.settings.description')"
    />

    <el-scrollbar class="translate-settings-body">
      <div class="settings-inner">
        <section class="settings-section">
          <div class="settings-block-title">{{ t('translate.settings.model') }}</div>
          <div class="settings-block-desc">{{ t('translate.settings.modelDesc') }}</div>
          <div v-if="sessionProviders.length === 0" class="settings-empty-tip">
            {{ t('translate.settings.noModelProvider') }}
          </div>
          <div v-else class="settings-grid">
            <label class="field">
              <span class="field-label">{{ t('translate.settings.provider') }}</span>
              <el-select
                v-model="form.providerId"
                :placeholder="t('translate.settings.chooseProvider')"
                @change="onProviderChange"
              >
                <el-option
                  v-for="provider in sessionProviders"
                  :key="provider.id"
                  :label="provider.name"
                  :value="provider.id"
                />
              </el-select>
            </label>
            <label class="field">
              <span class="field-label">{{ t('translate.settings.modelId') }}</span>
              <el-select
                v-model="form.modelId"
                :placeholder="t('translate.settings.chooseModel')"
                :disabled="!form.providerId"
              >
                <el-option
                  v-for="model in providerModels"
                  :key="model.id"
                  :label="model.id"
                  :value="model.id"
                />
              </el-select>
            </label>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-block-title">{{ t('translate.settings.defaultLanguage') }}</div>
          <div class="settings-block-desc">{{ t('translate.settings.defaultLanguageDesc') }}</div>
          <div class="settings-grid three">
            <label class="field">
              <span class="field-label">{{ t('translate.settings.sourceLang') }}</span>
              <el-select v-model="form.sourceLang" filterable>
                <el-option
                  v-for="code in sourceLanguages"
                  :key="code"
                  :label="t(`translate.language.${code}`)"
                  :value="code"
                />
              </el-select>
            </label>
            <label class="field">
              <span class="field-label">{{ t('translate.settings.targetLang') }}</span>
              <el-select v-model="form.targetLang" filterable>
                <el-option
                  v-for="code in targetLanguages"
                  :key="code"
                  :label="t(`translate.language.${code}`)"
                  :value="code"
                />
              </el-select>
            </label>
            <label class="field">
              <span class="field-label">{{ t('translate.settings.style') }}</span>
              <el-select v-model="form.style">
                <el-option
                  v-for="style in TRANSLATE_STYLES"
                  :key="style"
                  :label="t(`translate.style.${style}`)"
                  :value="style"
                />
              </el-select>
            </label>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-block-title">{{ t('translate.settings.output') }}</div>
          <div class="settings-block-desc">{{ t('translate.settings.outputDesc') }}</div>
          <div class="switch-list">
            <div class="switch-row">
              <div class="switch-copy">
                <div class="switch-label">{{ t('translate.settings.preserveFormat') }}</div>
                <div class="switch-hint">{{ t('translate.settings.preserveFormatHint') }}</div>
              </div>
              <el-switch v-model="form.preserveFormat" />
            </div>
            <div class="switch-row">
              <div class="switch-copy">
                <div class="switch-label">{{ t('translate.settings.stream') }}</div>
                <div class="switch-hint">{{ t('translate.settings.streamHint') }}</div>
              </div>
              <el-switch v-model="form.stream" />
            </div>
            <div class="switch-row">
              <div class="switch-copy">
                <div class="switch-label">{{ t('translate.settings.autoCopy') }}</div>
                <div class="switch-hint">{{ t('translate.settings.autoCopyHint') }}</div>
              </div>
              <el-switch v-model="form.autoCopy" />
            </div>
          </div>
        </section>

        <section class="settings-section">
          <div class="settings-block-title">{{ t('translate.settings.custom') }}</div>
          <div class="settings-block-desc">{{ t('translate.settings.customDesc') }}</div>
          <el-input
            v-model="form.customInstruction"
            type="textarea"
            :rows="3"
            resize="vertical"
            :maxlength="TRANSLATE_CUSTOM_INSTRUCTION_MAX_CHARS"
            show-word-limit
            :placeholder="t('translate.settings.customPlaceholder')"
          />
          <div class="settings-block-title sub-title">{{ t('translate.settings.glossary') }}</div>
          <div class="settings-block-desc">{{ t('translate.settings.glossaryDesc') }}</div>
          <el-input
            v-model="form.glossary"
            type="textarea"
            :rows="4"
            resize="vertical"
            :maxlength="TRANSLATE_GLOSSARY_MAX_CHARS"
            show-word-limit
            :placeholder="t('translate.settings.glossaryPlaceholder')"
          />
        </section>

        <footer class="settings-footer">
          <span class="settings-status">{{ t('translate.settings.savedHint') }}</span>
          <el-button type="primary" :loading="saving" :disabled="!dirty" @click="save">
            {{ saving ? t('translate.settings.saving') : t('translate.settings.save') }}
          </el-button>
        </footer>
      </div>
    </el-scrollbar>
  </section>
</template>

<style scoped lang="scss">
.translate-settings {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--desk-bg);
}

.translate-settings-body {
  flex: 1;
  min-height: 0;
}

.settings-inner {
  max-width: 760px;
  padding: 14px 28px 32px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.settings-section {
  padding: 16px 18px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-lg);
  background: var(--desk-surface-content);
}

.settings-block-title {
  color: var(--desk-text);
  font-size: var(--desk-font-base);
  font-weight: 600;
  line-height: 20px;
}

.settings-block-title.sub-title {
  margin-top: 16px;
}

.settings-block-desc {
  margin-top: 3px;
  margin-bottom: 12px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 18px;
}

.settings-empty-tip {
  padding: 10px 12px;
  border: 1px dashed var(--desk-border);
  border-radius: var(--desk-radius-sm);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  line-height: 1.6;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.settings-grid.three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.field {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label {
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  font-weight: 500;
}

.field :deep(.el-select__wrapper) {
  min-height: var(--desk-control-sm);
  border-radius: var(--desk-radius-sm);
  font-size: var(--desk-font-sm);
}

.switch-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 0;
}

.switch-row + .switch-row {
  border-top: 1px solid var(--desk-border-soft);
}

.switch-copy {
  min-width: 0;
}

.switch-label {
  color: var(--desk-text);
  font-size: var(--desk-font-sm);
}

.switch-hint {
  margin-top: 2px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
}

.settings-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
}

.settings-status {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

@media (max-width: 1080px) {
  .settings-grid.three {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
