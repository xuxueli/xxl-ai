<!--
  访客信息 / 帮助中心弹框：展示当前访客标识与平台介绍。

  @author xxl-ai 2026-12-27
-->
<script setup lang="ts">
import { t } from '@/i18n'
import defaultSettings from '@/default-settings'
import modal from '@/utils/modal'
import { copyText } from '@/utils/clipboard'

/** 平台外链（与管理端帮助中心一致） */
const GITHUB_URL = 'https://github.com/xuxueli/xxl-ai'
const DOCS_URL = 'https://www.xuxueli.com/xxl-ai/'

const props = defineProps<{ visitorId: string }>()
const visitorVisible = defineModel<boolean>('visitorVisible', { required: true })
const helpVisible = defineModel<boolean>('helpVisible', { required: true })

const { brandName, version } = defaultSettings

/** 复制访客标识 */
async function copyVisitorId() {
  if (!props.visitorId) return
  await copyText(props.visitorId)
  modal.msgSuccess(t('business.chat.copySuccess'))
}

/** 打开外部链接 */
function openExternal(url: string) {
  window.open(url, '_blank')
}
</script>

<template>
  <!-- 访客信息弹框：展示当前访客标识 -->
  <el-dialog v-model="visitorVisible" :title="t('business.chat.visitorInfo')" width="min(520px, 92vw)" append-to-body>
    <el-descriptions :column="1" border>
      <el-descriptions-item :label="t('business.chat.visitorId')">
        <span class="visitor-id">{{ visitorId }}</span>
      </el-descriptions-item>
    </el-descriptions>
    <template #footer>
      <el-button icon="CopyDocument" @click="copyVisitorId">{{ t('common.copy') }}</el-button>
      <el-button type="primary" @click="visitorVisible = false">{{ t('modal.confirmButton') }}</el-button>
    </template>
  </el-dialog>

  <!-- 帮助中心弹框：平台介绍（与管理端帮助中心一致） -->
  <el-dialog v-model="helpVisible" :title="t('business.chat.helpCenter')" width="min(720px, 92vw)" append-to-body>
    <div class="about-card">
      <h2>{{ brandName }}｜{{ t('app.title') }}</h2>
      <p>{{ t('help.intro') }}</p>
      <div class="about-actions">
        <el-button plain icon="Cloudy" @click="openExternal(GITHUB_URL)">{{ t('help.github') }}</el-button>
        <el-button plain icon="HomeFilled" @click="openExternal(DOCS_URL)">{{ t('help.docs') }}</el-button>
      </div>
      <el-divider />
      <p class="about-footer">Powered by <b>{{ brandName }}</b> v{{ version }}</p>
    </div>
  </el-dialog>
</template>

<style scoped>
/* 访客信息弹框：访客标识 */
.visitor-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  word-break: break-all;
  color: var(--ac-text);
}

/* 帮助中心弹框：平台介绍 */
.about-card {
  color: var(--ac-text-regular);

  h2 {
    margin: 0 0 12px;
    font-size: 20px;
    font-weight: 400;
    color: var(--ac-text);
  }

  p {
    margin: 0 0 14px;
    line-height: 1.7;
  }
}

.about-actions {
  display: flex;
  gap: 10px;
}

.about-footer {
  font-size: 13px;
  color: var(--ac-text-secondary);
}
</style>
