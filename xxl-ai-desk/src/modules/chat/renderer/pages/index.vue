<script setup lang="ts">
/* 对话页：按最近会话 key 的 LRU 同时挂载最多 10 个会话面板（对话区 + 工具面板），切换只做显隐 */
import { computed, watch } from 'vue'
import ChatRegion from '@modules/chat/renderer/components/ChatRegion.vue'
import { ToolPanelLayout } from '@modules/toolPanel/toolPanel/renderer'
import { useChatStore } from '@modules/chat/renderer'
import { DRAFT_SESSION_KEY, sessionKeyOf } from '@modules/toolPanel/toolPanel/renderer'
import { useProjectStore } from '@modules/plugin/project/renderer'
import { useRecentSessions } from '@modules/chat/renderer/composables/useRecentSessions'

const chat = useChatStore()
const projectStore = useProjectStore()

/* 当前会话 key：真实会话 id；新建对话草稿态使用固定 key */
const sessionKey = computed(() => sessionKeyOf(chat.currentId))
/* 最近使用的会话 key（最多 10 个，LRU 淘汰） */
const { recentKeys } = useRecentSessions(sessionKey)

/* 会话 key → 会话 id（草稿为 0） */
function sessionIdOf(key: string): number {
  return key === DRAFT_SESSION_KEY ? 0 : Number(key)
}

/* 会话 key → 所属项目（草稿取当前选择项目） */
function projectOf(key: string) {
  if (key === DRAFT_SESSION_KEY) {
    return projectStore.projects.find((item) => item.id === projectStore.currentId) ?? null
  }
  const session = chat.sessions.find((item) => item.id === Number(key))
  return projectStore.projects.find((item) => item.id === session?.projectId) ?? null
}

/* 最近会话 key → 面板渲染数据：一次性推导 id 与项目信息，模板直接遍历 */
const panes = computed(() =>
  recentKeys.value.map((key) => {
    const project = projectOf(key)
    return {
      key,
      sessionId: sessionIdOf(key),
      projectId: project?.id,
      projectPath: project?.path,
      projectName: project?.name
    }
  })
)

/* 会话被删除后从最近列表移除，避免保留空面板 */
watch(
  () => chat.sessions.map((item) => String(item.id)).join('\u0000'),
  () => {
    const valid = new Set(chat.sessions.map((item) => String(item.id)))
    recentKeys.value = recentKeys.value.filter(
      (key) => key === DRAFT_SESSION_KEY || valid.has(key)
    )
  }
)

/* 重新进入对话页：消息缓存可能已随面板卸载释放，按需重新加载当前会话 */
if (chat.currentId) {
  void chat.selectSession(chat.currentId)
}
</script>

<template>
  <div class="chat-page">
    <ToolPanelLayout
      v-for="pane in panes"
      v-show="pane.key === sessionKey"
      :key="pane.key"
      :session-id="pane.key"
      :active="pane.key === sessionKey"
      :root="pane.projectPath"
      :project-name="pane.projectName"
      :project-id="pane.projectId"
    >
      <ChatRegion
        :session-id="pane.sessionId"
        :session-key="pane.key"
        :active="pane.key === sessionKey"
        :project-root="pane.projectPath"
      />
    </ToolPanelLayout>
  </div>
</template>

<style scoped lang="scss">
.chat-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.chat-page > * {
  flex: 1;
  min-height: 0;
}
</style>
