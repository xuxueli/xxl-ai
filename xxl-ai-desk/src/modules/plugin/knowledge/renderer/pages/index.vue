<script setup lang="ts">
/*
 * 知识库页：扩展中心「知识库」子页，列表与文档管理通过 query.baseId 切换。
 * @author xuxueli 2026-12-13
 */
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { t } from '@modules/common/renderer/i18n'
import { PluginCenterShell } from '@modules/plugin/plugin/renderer'
import { useKnowledgeStore } from '@modules/plugin/knowledge/renderer/store'
import KnowledgeBaseList from '@modules/plugin/knowledge/renderer/components/KnowledgeBaseList.vue'
import KnowledgeDocPanel from '@modules/plugin/knowledge/renderer/components/KnowledgeDocPanel.vue'

const route = useRoute()
const router = useRouter()
const store = useKnowledgeStore()

/* 文档管理态：路由 query 带 baseId */
const baseId = computed(() => Number(route.query.baseId ?? 0))

const title = computed(() =>
  baseId.value ? t('knowledge.docManage') : t('plugin.knowledge')
)
const description = computed(() =>
  baseId.value ? t('knowledge.docIntro') : t('knowledge.intro')
)

onMounted(() => {
  /* 文档管理态可能直接带 query 打开：先加载知识库以回显名称；列表态由列表组件自行加载 */
  if (baseId.value && !store.loaded) {
    void store.loadBases()
  }
})

/* 进入文档管理：query 变化不改变路由 path，侧栏高亮保持不变 */
function openDocs(id: number): void {
  void router.push({ path: '/plugin/knowledge', query: { baseId: String(id) } })
}

/* 返回列表 */
function backToList(): void {
  void router.replace({ path: '/plugin/knowledge' })
}
</script>

<template>
  <PluginCenterShell :title="title" :description="description">
    <div class="knowledge-body">
      <KnowledgeDocPanel
        v-if="baseId"
        :base-id="baseId"
        @back="backToList"
      />
      <KnowledgeBaseList v-else @open-docs="(item) => openDocs(item.id)" />
    </div>
  </PluginCenterShell>
</template>

<style scoped lang="scss">
/* 正文：在外壳滚动区内补充左右与底部间距 */
.knowledge-body {
  padding: 0 28px 32px;
  font-size: var(--desk-font-base);
  --el-font-size-base: var(--desk-font-base);
}
</style>
