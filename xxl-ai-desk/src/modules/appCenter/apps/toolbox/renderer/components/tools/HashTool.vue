<script setup lang="ts">
/*
 * 哈希工具：使用 WebCrypto 计算 SHA 系列摘要，输入变化后自动重算。
 * @author xuxueli 2026-11-29
 */
import { onBeforeUnmount, toRef, watch } from 'vue'
import { Delete } from '@element-plus/icons-vue'
import { DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import { toolboxState } from '../../store'
import { HASH_ALGORITHMS, hashText, type HashAlgorithm } from '../../utils/hash'
import CopyButton from '../CopyButton.vue'
import SegmentedControl from '../SegmentedControl.vue'
import ToolPane from '../ToolPane.vue'

/* 输入、算法与结果：绑到工具箱状态，离开页面后再返回仍保留 */
const input = toRef(toolboxState.hash, 'input')
const algorithm = toRef(toolboxState.hash, 'algorithm')
const result = toRef(toolboxState.hash, 'result')
/* 结果对应的算法：算法切换后仍能准确标注旧结果 */
const resultAlgorithm = toRef(toolboxState.hash, 'resultAlgorithm')
const failed = toRef(toolboxState.hash, 'failed')
let hashTimer = 0
let runToken = 0

/* 算法选项 */
const algorithmOptions = HASH_ALGORITHMS.map((item) => ({ value: item, label: item }))

/* 计算摘要：丢弃过期请求结果 */
async function compute(): Promise<void> {
  /* 无条件自增：清空输入时也要让在途摘要失效，避免旧结果回填 */
  const token = ++runToken
  if (!input.value) {
    result.value = ''
    failed.value = false
    return
  }
  try {
    const digest = await hashText(input.value, algorithm.value as HashAlgorithm)
    if (token === runToken) {
      result.value = digest
      resultAlgorithm.value = algorithm.value
      failed.value = false
    }
  } catch {
    if (token === runToken) {
      result.value = ''
      failed.value = true
    }
  }
}

/* 输入或算法变化：300ms 去抖后自动计算 */
watch([input, algorithm], () => {
  window.clearTimeout(hashTimer)
  hashTimer = window.setTimeout(() => {
    void compute()
  }, 300)
})

/* 清空：同时作废在途计算 */
function clear(): void {
  window.clearTimeout(hashTimer)
  runToken += 1
  input.value = ''
  result.value = ''
  failed.value = false
}

onBeforeUnmount(() => window.clearTimeout(hashTimer))
</script>

<template>
  <div class="toolbox-tool">
    <div class="toolbox-toolbar">
      <span class="toolbox-muted algorithm-label">{{ t('toolbox.hash.algorithm') }}</span>
      <SegmentedControl v-model="algorithm" :options="algorithmOptions" />
      <button class="toolbox-button primary" type="button" :disabled="!input" @click="compute">
        {{ t('toolbox.hash.compute') }}
      </button>
    </div>

    <div class="toolbox-grid code-lines">
      <ToolPane :title="t('toolbox.common.input')">
        <template #actions>
          <DeskTooltip :content="t('toolbox.common.clear')">
            <button class="toolbox-icon-button" type="button" @click="clear">
              <el-icon><Delete /></el-icon>
            </button>
          </DeskTooltip>
        </template>
        <textarea
          v-model="input"
          class="toolbox-textarea"
          spellcheck="false"
          :placeholder="t('toolbox.hash.placeholder')"
          @keydown.meta.enter.prevent="compute"
          @keydown.ctrl.enter.prevent="compute"
        ></textarea>
      </ToolPane>

      <ToolPane :title="t('toolbox.common.output')">
        <template #actions>
          <CopyButton :text="result" compact />
        </template>
        <div v-if="failed" class="toolbox-error">{{ t('toolbox.hash.failed', [algorithm]) }}</div>
        <div v-else-if="result" class="hash-result">
          <div class="hash-algorithm">{{ resultAlgorithm }}</div>
          <pre class="toolbox-output wrap">{{ result }}</pre>
        </div>
        <div v-else class="toolbox-empty">{{ t('toolbox.hash.emptyOutput') }}</div>
      </ToolPane>
    </div>
  </div>
</template>

<style scoped lang="scss">
.algorithm-label {
  font-size: var(--desk-font-xs);
}

.hash-result {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.hash-algorithm {
  flex-shrink: 0;
  padding: 10px 12px 0;
  background: var(--desk-code-bg);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.hash-result .toolbox-output {
  flex: 1;
  min-height: 0;
  height: auto;
  overflow: auto;
}
</style>
