<script setup lang="ts">
/*
 * 文本翻译页：语言选择、风格选择、原文输入与流式译文。
 * @author xuxueli 2026-12-19
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  CopyDocument,
  Delete,
  MagicStick,
  RefreshRight,
  Switch,
  VideoPause
} from '@element-plus/icons-vue'
import { DeskEmpty, DeskTooltip, MarkdownBlock, PageHeading } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import { writeClipboard } from '@modules/common/renderer/utils/clipboard'
import {
  AUTO_LANGUAGE,
  TRANSLATE_LANGUAGES,
  TRANSLATE_STYLES,
  TRANSLATE_TEXT_MAX_CHARS
} from '../../shared'
import { useTranslateStore } from '../store'

const store = useTranslateStore()
const copied = ref(false)
let copyTimer = 0

/* 源语言选项：自动检测 + 常用语言 */
const sourceLanguages = computed(() => [
  AUTO_LANGUAGE,
  ...TRANSLATE_LANGUAGES.map((language) => language.code)
])
/* 目标语言选项：常用语言，不含自动检测 */
const targetLanguages = computed(() => TRANSLATE_LANGUAGES.map((language) => language.code))

/* 是否有可复制译文 */
const hasOutput = computed(() => store.outputText.length > 0)

/* 复制译文：复用公共剪贴板工具，失败给出提示 */
async function copyOutput(): Promise<void> {
  if (!store.outputText) {
    return
  }
  if (!(await writeClipboard(store.outputText))) {
    ElMessage.error(t('translate.text.copyFailed'))
    return
  }
  copied.value = true
  window.clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copied.value = false
  }, 1500)
}

/* 粘贴：读取失败给出可读提示 */
async function pasteText(): Promise<void> {
  try {
    const text = await navigator.clipboard.readText()
    if (text) {
      store.inputText = text
    }
  } catch {
    ElMessage.warning(t('translate.text.pasteFailed'))
  }
}

/* 快捷键 Ctrl/Cmd + Enter 翻译 */
function onKeydown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    void store.translate()
  }
}

onBeforeUnmount(() => window.clearTimeout(copyTimer))
</script>

<template>
  <section class="translate-page">
    <PageHeading :title="t('translate.text.title')" :description="t('translate.text.description')" />

    <div class="translate-body">
      <div class="translate-workspace">
        <div class="translate-toolbar">
          <div class="lang-group">
            <el-select v-model="store.sourceLang" class="translate-select source-select" filterable>
              <el-option
                v-for="code in sourceLanguages"
                :key="code"
                :label="t(`translate.language.${code}`)"
                :value="code"
              />
            </el-select>

            <DeskTooltip :content="t('translate.text.swap')">
              <button
                class="swap-btn"
                type="button"
                :aria-label="t('translate.text.swap')"
                @click="store.swapLanguages()"
              >
                <el-icon><Switch /></el-icon>
              </button>
            </DeskTooltip>

            <el-select v-model="store.targetLang" class="translate-select target-select" filterable>
              <el-option
                v-for="code in targetLanguages"
                :key="code"
                :label="t(`translate.language.${code}`)"
                :value="code"
              />
            </el-select>
          </div>

          <span class="toolbar-divider"></span>

          <el-select v-model="store.style" class="translate-select style-select">
            <el-option
              v-for="style in TRANSLATE_STYLES"
              :key="style"
              :label="t(`translate.style.${style}`)"
              :value="style"
            />
          </el-select>

          <span class="translate-toolbar-spacer"></span>
          <span class="translate-shortcut">{{ t('translate.text.shortcutHint') }}</span>

          <button
            v-if="store.translating"
            class="translate-action-btn"
            type="button"
            @click="store.abort()"
          >
            <el-icon><VideoPause /></el-icon>
            {{ t('translate.text.stop') }}
          </button>
          <button
            v-else
            class="translate-action-btn primary"
            type="button"
            :disabled="store.overLimit || !store.inputText.trim()"
            @click="store.translate()"
          >
            <el-icon><MagicStick /></el-icon>
            {{ t('translate.text.translate') }}
          </button>
        </div>

        <div v-if="store.error" class="translate-error" role="alert">{{ store.error }}</div>

        <div class="translate-panes">
          <section class="translate-pane">
            <header class="translate-pane-head">
              <div class="translate-pane-heading">
                <span class="translate-pane-title">{{ t('translate.text.source') }}</span>
                <span class="translate-lang-chip">
                  {{ t(`translate.language.${store.sourceLang}`) }}
                </span>
              </div>
              <div class="translate-pane-actions">
                <DeskTooltip :content="t('translate.text.paste')">
                  <button
                    class="translate-icon-btn"
                    type="button"
                    :aria-label="t('translate.text.paste')"
                    @click="pasteText"
                  >
                    <el-icon><CopyDocument /></el-icon>
                  </button>
                </DeskTooltip>
                <DeskTooltip :content="t('translate.text.clear')">
                  <button
                    class="translate-icon-btn"
                    type="button"
                    :disabled="!store.inputText && !store.outputText"
                    :aria-label="t('translate.text.clear')"
                    @click="store.clear()"
                  >
                    <el-icon><Delete /></el-icon>
                  </button>
                </DeskTooltip>
              </div>
            </header>
            <textarea
              v-model="store.inputText"
              class="translate-textarea"
              :placeholder="t('translate.text.sourcePlaceholder')"
              spellcheck="false"
              @keydown="onKeydown"
            ></textarea>
            <footer class="translate-pane-foot">
              <span class="translate-count" :class="{ over: store.overLimit }">
                {{
                  t('translate.text.charCount', [store.inputText.length, TRANSLATE_TEXT_MAX_CHARS])
                }}
              </span>
            </footer>
          </section>

          <section class="translate-pane">
            <header class="translate-pane-head">
              <div class="translate-pane-heading">
                <span class="translate-pane-title">{{ t('translate.text.result') }}</span>
                <span class="translate-lang-chip">
                  {{ t(`translate.language.${store.targetLang}`) }}
                </span>
              </div>
              <div class="translate-pane-actions">
                <DeskTooltip
                  :content="copied ? t('translate.text.copied') : t('translate.text.copy')"
                >
                  <button
                    class="translate-icon-btn"
                    type="button"
                    :disabled="!hasOutput"
                    :aria-label="t('translate.text.copy')"
                    @click="copyOutput"
                  >
                    <el-icon><CopyDocument /></el-icon>
                  </button>
                </DeskTooltip>
                <DeskTooltip :content="t('translate.text.retry')">
                  <button
                    class="translate-icon-btn"
                    type="button"
                    :disabled="store.translating || !store.inputText.trim()"
                    :aria-label="t('translate.text.retry')"
                    @click="store.translate()"
                  >
                    <el-icon><RefreshRight /></el-icon>
                  </button>
                </DeskTooltip>
              </div>
            </header>

            <div class="translate-result">
              <template v-if="hasOutput">
                <div class="translate-output" :class="{ streaming: store.translating }">
                  <MarkdownBlock :content="store.outputText" />
                </div>
              </template>
              <div v-else-if="store.translating" class="translate-loading">
                <span class="translate-loading-dot"></span>
                <span class="translate-loading-dot"></span>
                <span class="translate-loading-dot"></span>
                <span>{{ t('translate.text.translatingHint') }}</span>
              </div>
              <DeskEmpty
                v-else
                :description="t('translate.text.emptyTitle')"
                :tip="t('translate.text.emptyTip')"
                :size="56"
              />
            </div>

            <footer class="translate-pane-foot">
              <span class="translate-count">
                {{ t('translate.text.charCountOnly', [store.outputText.length]) }}
              </span>
            </footer>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.translate-page {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--desk-bg);
}

.translate-body {
  flex: 1;
  min-height: 0;
  padding: 12px 28px 20px;
  display: flex;
  justify-content: center;
  overflow: hidden;
}

.translate-workspace {
  width: 100%;
  max-width: 1200px;
  min-height: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-lg);
  background: var(--desk-surface-content);
  box-shadow: var(--desk-shadow-soft);
}

.translate-toolbar {
  flex-shrink: 0;
  min-height: 50px;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid var(--desk-border);
  background: var(--desk-surface-elevated);
}

.lang-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.translate-select {
  width: 144px;
}

.style-select {
  width: 108px;
}

.translate-select :deep(.el-select__wrapper) {
  min-height: var(--desk-control-md);
  padding: 0 10px;
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-content);
  box-shadow: 0 0 0 1px var(--desk-border) inset;
  font-size: var(--desk-font-sm);
  transition: box-shadow var(--desk-motion-fast) var(--desk-motion-ease);
}

.translate-select :deep(.el-select__wrapper:hover) {
  box-shadow: 0 0 0 1px var(--desk-input-border-hover) inset;
}

.translate-select :deep(.el-select__wrapper.is-focused) {
  box-shadow: 0 0 0 1px var(--desk-input-border-focus) inset;
}

.swap-btn {
  width: var(--desk-control-md);
  height: var(--desk-control-md);
  padding: 0;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-pill);
  background: var(--desk-surface-content);
  color: var(--desk-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--desk-icon-sm);
  cursor: pointer;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease),
    border-color var(--desk-motion-fast) var(--desk-motion-ease);
}

.swap-btn:hover {
  border-color: var(--desk-btn-border);
  background: var(--desk-primary-soft);
  color: var(--desk-primary);
}

.toolbar-divider {
  width: 1px;
  height: 20px;
  background: var(--desk-border);
}

.translate-toolbar-spacer {
  flex: 1;
}

.translate-shortcut {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  white-space: nowrap;
}

.translate-action-btn {
  height: var(--desk-control-md);
  padding: 0 16px;
  border: 1px solid var(--desk-border);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-content);
  color: var(--desk-text-secondary);
  font-family: inherit;
  font-size: var(--desk-font-sm);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    border-color var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.translate-action-btn:hover:not(:disabled) {
  background: var(--desk-primary-soft);
  border-color: var(--desk-input-border-hover);
  color: var(--desk-text);
}

.translate-action-btn.primary {
  border-color: color-mix(in srgb, var(--desk-primary) 38%, var(--desk-border));
  background: color-mix(in srgb, var(--desk-primary) 14%, var(--desk-surface-content));
  color: var(--desk-primary);
  box-shadow: var(--desk-shadow-soft);
}

.translate-action-btn.primary:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--desk-primary) 52%, var(--desk-border));
  background: color-mix(in srgb, var(--desk-primary) 20%, var(--desk-surface-content));
  color: var(--desk-primary);
}

.translate-action-btn:disabled {
  opacity: 0.45;
  cursor: default;
  box-shadow: none;
}

.translate-error {
  flex-shrink: 0;
  padding: 8px 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--desk-danger) 28%, var(--desk-border));
  background: color-mix(in srgb, var(--desk-danger) 8%, transparent);
  color: var(--desk-danger);
  font-size: var(--desk-font-xs);
  line-height: 1.5;
}

.translate-panes {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.translate-pane {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.translate-pane + .translate-pane {
  border-left: 1px solid var(--desk-border);
}

.translate-pane-head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px 10px 18px;
  border-bottom: 1px solid var(--desk-border-soft);
}

.translate-pane-heading {
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.translate-pane-title {
  color: var(--desk-text);
  font-size: var(--desk-font-sm);
  font-weight: 600;
}

.translate-lang-chip {
  padding: 1px 7px;
  border-radius: var(--desk-radius-pill);
  background: var(--desk-chip-bg);
  color: var(--desk-text-secondary);
  font-size: var(--desk-font-xs);
  line-height: 18px;
  white-space: nowrap;
}

.translate-pane-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.translate-icon-btn {
  width: var(--desk-control-sm);
  height: var(--desk-control-sm);
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--desk-radius-sm);
  background: transparent;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-icon-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background var(--desk-motion-fast) var(--desk-motion-ease),
    color var(--desk-motion-fast) var(--desk-motion-ease);
}

.translate-icon-btn:hover:not(:disabled) {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.translate-icon-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.translate-textarea {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 18px 20px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--desk-text);
  font-family: inherit;
  font-size: var(--desk-font-md);
  line-height: 1.75;
}

.translate-textarea::placeholder {
  color: var(--desk-text-tertiary);
}

.translate-pane-foot {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
  padding: 6px 16px;
  border-top: 1px solid var(--desk-border-soft);
  background: color-mix(in srgb, var(--desk-surface-elevated) 46%, transparent);
}

.translate-count {
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
  font-variant-numeric: tabular-nums;
}

.translate-count.over {
  color: var(--desk-danger);
}

.translate-result {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
}

.translate-output {
  padding: 18px 20px;
  color: var(--desk-text);
  font-size: var(--desk-font-md);
  line-height: 1.75;
  word-break: break-word;
}

.translate-output :deep(.markdown-body) {
  font-size: var(--desk-font-md);
  line-height: 1.75;
}

.translate-output.streaming :deep(.markdown-body-content > :last-child::after) {
  content: '';
  display: inline-block;
  width: 6px;
  height: 1em;
  margin-left: 2px;
  vertical-align: -2px;
  border-radius: 1px;
  background: var(--desk-primary);
  opacity: 0.65;
  animation: translate-cursor 1s steps(1) infinite;
}

@keyframes translate-cursor {
  50% {
    opacity: 0;
  }
}

.translate-loading {
  padding: 18px 20px;
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-sm);
}

.translate-loading-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--desk-text-tertiary);
  animation: translate-dot 1s ease-in-out infinite;
}

.translate-loading-dot:nth-child(2) {
  animation-delay: 0.15s;
}

.translate-loading-dot:nth-child(3) {
  margin-right: 4px;
  animation-delay: 0.3s;
}

@keyframes translate-dot {
  0%,
  100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  50% {
    opacity: 0.9;
    transform: translateY(-2px);
  }
}

.translate-result :deep(.el-empty) {
  margin: auto;
  padding: 18px;
}

@media (max-width: 1100px) {
  .translate-shortcut {
    display: none;
  }
}
</style>
