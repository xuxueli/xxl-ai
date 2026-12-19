<script setup lang="ts">
/*
 * 编码转换工具：Base64 / URL / HTML / Unicode 双向实时转换。
 * @author xuxueli 2026-11-29
 */
import { computed, toRef } from 'vue'
import { Delete } from '@element-plus/icons-vue'
import { DeskTooltip } from '@modules/common/renderer/components'
import { t } from '@modules/common/renderer/i18n'
import { toolboxState } from '../../store'
import { transformEncoding, type EncodingMode } from '../../utils/encoding'
import CopyButton from '../CopyButton.vue'
import SegmentedControl from '../SegmentedControl.vue'
import ToolPane from '../ToolPane.vue'

/* 输入与转换选项：绑到工具箱状态，离开页面后再返回仍保留 */
const input = toRef(toolboxState.encoding, 'input')
const kind = toRef(toolboxState.encoding, 'kind')
const direction = toRef(toolboxState.encoding, 'direction')

/* 转换类型选项 */
const kindOptions = computed(() => [
  { value: 'base64', label: t('toolbox.encoding.base64') },
  { value: 'url', label: t('toolbox.encoding.url') },
  { value: 'html', label: t('toolbox.encoding.html') },
  { value: 'unicode', label: t('toolbox.encoding.unicode') }
])

/* 方向选项 */
const directionOptions = computed(() => [
  { value: 'encode', label: t('toolbox.encoding.encode') },
  { value: 'decode', label: t('toolbox.encoding.decode') }
])

/* 实时结果 */
const result = computed(() =>
  transformEncoding(`${kind.value}-${direction.value}` as EncodingMode, input.value)
)

/* 清空输入 */
function clear(): void {
  input.value = ''
}
</script>

<template>
  <div class="toolbox-tool">
    <div class="toolbox-toolbar">
      <span class="toolbox-muted option-label">{{ t('toolbox.encoding.kind') }}</span>
      <SegmentedControl v-model="kind" :options="kindOptions" />
      <span class="toolbox-muted option-label">{{ t('toolbox.encoding.direction') }}</span>
      <SegmentedControl v-model="direction" :options="directionOptions" />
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
          :placeholder="t('toolbox.encoding.placeholder')"
        ></textarea>
      </ToolPane>

      <ToolPane :title="t('toolbox.common.output')">
        <template #actions>
          <CopyButton :text="result.text" compact />
        </template>
        <div v-if="result.failed" class="toolbox-error">{{ t('toolbox.encoding.decodeFailed') }}</div>
        <pre v-else-if="result.text" class="toolbox-output wrap">{{ result.text }}</pre>
        <div v-else class="toolbox-empty">{{ t('toolbox.encoding.emptyOutput') }}</div>
      </ToolPane>
    </div>
  </div>
</template>

<style scoped lang="scss">
.option-label {
  font-size: var(--desk-font-xs);
}
</style>
