<script setup lang="ts">
/*
 * Bot 会话页：参考普通会话的消息宽度、导航刻度与输入区，只保留 Bot 对话所需能力。
 * @author xuxueli 2026-12-13
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { api } from '@modules/common/renderer/api'
import { isReasoningModel, isSessionModel, type ReasoningLevel } from '@modules/common/shared/model'
import { useSettingsStore } from '@modules/settings/settings/renderer'
import { useChatStore } from '@modules/chat/renderer'
import type { ProviderDTO } from '@modules/settings/provider/shared'
import BotMessageItem from '../../components/BotMessageItem.vue'
import BotConversationRail from '../../components/BotConversationRail.vue'
import BotTaskDock from '../../components/BotTaskDock.vue'
import BotComposer from '../../components/BotComposer.vue'
import { useBotStore } from '../../store'

const router = useRouter()
const store = useBotStore()
const settings = useSettingsStore()
const chatStore = useChatStore()
const providers = ref<ProviderDTO[]>([])
const scrollRef = ref<HTMLElement | null>(null)
const composerRef = ref()
const nearBottom = ref(true)
let scrollFrame = 0

const hasMessages = computed(() => store.messages.length > 0)

/* 空态：无消息且非载入中；空态下标题与输入框作为一组整体居中 */
const emptyState = computed(() => !hasMessages.value && !store.loading)

/* 未配置 / 未启用提示；显示在空态标题上方 */
const setupHint = computed(() => {
  if (!store.bot) {
    return ''
  }
  if (!store.bot.enabled) {
    return t('bot.chat.disabled')
  }
  return store.configured ? '' : t('bot.chat.setup')
})

/* 当前模型与候选：按供应商分组，只展示会话模型 */
const modelKey = computed(
  () => `${store.bot?.providerId ?? 0}::${store.bot?.modelId ?? ''}`
)
const currentModel = computed(
  () =>
    providers.value
      .find((item) => item.id === store.bot?.providerId)
      ?.models.find((model) => model.id === store.bot?.modelId) ?? null
)
const showReasoning = computed(
  () => Boolean(currentModel.value && isReasoningModel(currentModel.value))
)
const modelProviders = computed(() =>
  providers.value
    .filter((item) => item.enabled)
    .map((item) => ({
      id: item.id,
      name: item.name,
      models: item.models.filter((model) => isSessionModel(model))
    }))
    .filter((item) => item.models.length > 0)
)

/* 流式内容签名：末条正文增长时跟随吸底 */
const streamSignature = computed(() => {
  const last = store.messages[store.messages.length - 1]
  return `${store.messages.length}|${last?.content.length ?? 0}`
})

function scrollToBottom(force = false): void {
  if (!force && !nearBottom.value) {
    return
  }
  if (scrollFrame) {
    return
  }
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    if (scrollRef.value) {
      scrollRef.value.scrollTop = scrollRef.value.scrollHeight
    }
  })
}

function handleScroll(): void {
  const el = scrollRef.value
  if (!el) {
    return
  }
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

function goBottom(): void {
  nearBottom.value = true
  scrollToBottom(true)
}

function goConfig(): void {
  void router.push('/bot/config')
}

async function onSend(text: string): Promise<void> {
  try {
    await store.send(text)
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function openSession(sessionId: number): Promise<void> {
  await chatStore.selectSession(sessionId)
  await router.push('/')
}

function onEditMessage(content: string): void {
  composerRef.value?.setDraft(content)
}

async function onRemoveMessage(message: { id: number }): Promise<void> {
  if (store.streaming) {
    ElMessage.warning(t('chat.deleteMessageRunning'))
    return
  }
  try {
    await ElMessageBox.confirm(t('chat.deleteMessageConfirm'), t('chat.deleteMessage'), {
      type: 'warning',
      confirmButtonText: t('common.delete'),
      cancelButtonText: t('common.cancel')
    })
  } catch {
    return
  }
  try {
    await store.removeMessage(message.id)
    ElMessage.success(t('common.deleted'))
  } catch (error) {
    ElMessage.error(t('common.deleteFailed', [(error as Error).message]))
  }
}

async function onStop(): Promise<void> {
  try {
    await store.abort()
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function onReasoningChange(level: ReasoningLevel): Promise<void> {
  try {
    await store.save({ reasoningLevel: level })
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function onModelChange(value: string): Promise<void> {
  if (value === '__new_provider__') {
    await router.push({ path: '/settings', query: { tab: 'providers' } })
    return
  }
  const index = value.indexOf('::')
  if (index < 0) {
    return
  }
  const providerId = Number(value.slice(0, index)) || 0
  const modelId = value.slice(index + 2)
  if (!providerId || !modelId) {
    return
  }
  try {
    await store.save({ providerId, modelId })
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

watch(
  () => store.messages.length,
  () => scrollToBottom(true)
)

watch(streamSignature, () => scrollToBottom())

onMounted(async () => {
  store.bind()
  try {
    await Promise.all([
      store.loadAll(),
      api.provider.list().then((list) => {
        providers.value = list
      })
    ])
    await nextTick()
    scrollToBottom(true)
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
})

onBeforeUnmount(() => {
  store.unbindEvents()
})
</script>

<template>
  <div class="bot-chat" :class="{ empty: emptyState }">
    <div v-if="store.loading && !hasMessages" class="loading-wrap">
      <el-icon class="spin"><Loading /></el-icon>
    </div>

    <div v-else-if="!hasMessages" class="empty-wrap">
      <div class="bot-empty">
        <img
          v-if="settings.displayLogoUrl"
          class="empty-logo"
          :src="settings.displayLogoUrl"
          alt="logo"
        />
        <div v-if="setupHint" class="setup-bar">
          <span>{{ setupHint }}</span>
          <el-button link type="primary" @click="goConfig">
            {{ t('bot.chat.openConfig') }}
          </el-button>
        </div>
        <h1 class="empty-title">{{ t('bot.chat.empty') }}</h1>
      </div>
    </div>

    <div v-else class="body-wrap">
      <div ref="scrollRef" class="body" @scroll="handleScroll">
        <div class="inner">
          <BotMessageItem
            v-for="message in store.messages"
            :key="message.id"
            :message="message"
            @edit="onEditMessage"
            @remove="onRemoveMessage(message)"
            @open-session="openSession"
          />
        </div>
      </div>
      <BotConversationRail :messages="store.messages" :scroll-el="scrollRef" :active="true" />
    </div>

    <BotTaskDock v-if="hasMessages" @open="openSession" />

    <div class="footer">
      <button
        v-if="hasMessages && !nearBottom"
        type="button"
        class="scroll-to-bottom"
        :aria-label="t('bot.chat.scrollToBottom')"
        @click="goBottom"
      >
        <el-icon><ArrowDown /></el-icon>
      </button>
      <BotComposer
        ref="composerRef"
        :streaming="store.streaming"
        :disabled="!store.configured"
        :queue="store.queue"
        :model-key="modelKey"
        :model-providers="modelProviders"
        :reasoning-level="store.bot?.reasoningLevel ?? 'default'"
        :show-reasoning="showReasoning"
        @send="onSend"
        @stop="onStop"
        @change-model="onModelChange"
        @change-reasoning="onReasoningChange"
        @remove-queued="store.removeQueued"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.bot-chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--desk-surface-content);
}

/* 空态：标题与输入框作为一组整体垂直居中（整体略上移） */
.bot-chat.empty {
  justify-content: center;
  padding-bottom: 10vh;
}

.loading-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--desk-text-tertiary);
  font-size: var(--desk-icon-md);
}

.loading-wrap .spin {
  animation: bot-chat-spin 1s linear infinite;
}

@keyframes bot-chat-spin {
  to {
    transform: rotate(360deg);
  }
}

.empty-wrap {
  flex: 0 0 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.bot-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 0 24px;
  text-align: center;
}

.empty-logo {
  width: 51px;
  height: 51px;
  margin-bottom: 20px;
  border-radius: var(--desk-radius-lg);
  object-fit: contain;
  box-shadow: var(--desk-shadow);
}

.setup-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 560px;
  margin: 0 auto 16px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--desk-danger) 32%, transparent);
  border-radius: var(--desk-radius-md);
  background: var(--desk-surface-panel);
  color: var(--desk-text-tertiary);
  font-size: var(--desk-font-xs);
}

.empty-title {
  margin: 0;
  font-size: var(--desk-font-xl);
  font-weight: 600;
}

.body-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
}

.body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: 24px var(--desk-chat-gutter);
  overflow-y: auto;
  scrollbar-gutter: stable both-edges;
}

.inner {
  width: 100%;
  max-width: var(--desk-chat-width);
  margin: 0 auto;
}

.footer {
  position: relative;
  flex-shrink: 0;
}

.scroll-to-bottom {
  position: absolute;
  right: max(var(--desk-chat-content-gutter), calc((100% - var(--desk-chat-width)) / 2));
  bottom: calc(100% + 6px);
  z-index: 10;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--desk-border);
  border-radius: 50%;
  background: var(--desk-bg-elevated);
  color: var(--desk-text-secondary);
  cursor: pointer;
  box-shadow: var(--desk-shadow);
}

.scroll-to-bottom:hover {
  color: var(--desk-text);
  border-color: var(--desk-text-tertiary);
}
</style>
