<script setup lang="ts">
/*
 * 工具箱应用页：左侧工具导航 + 右侧工具工作区。
 * @author xuxueli 2026-11-29
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppCenterStore } from '@modules/appCenter/appCenter/renderer'
import { STORAGE_KEYS } from '@modules/common/renderer/config/storageKeys'
import { TOOLBOX_TOOLS } from '../config/tools'
import ToolboxNav from '../components/ToolboxNav.vue'
import ToolPanel from '../components/ToolPanel.vue'

const router = useRouter()
const appCenter = useAppCenterStore()

/* 读取并校正上次选中的工具 */
function readActiveTool(): string {
  const saved = localStorage.getItem(STORAGE_KEYS.toolboxActiveTool)
  return TOOLBOX_TOOLS.find((tool) => tool.id === saved)?.id ?? TOOLBOX_TOOLS[0].id
}

const activeId = ref(readActiveTool())
const activeTool = computed(
  () => TOOLBOX_TOOLS.find((tool) => tool.id === activeId.value) ?? TOOLBOX_TOOLS[0]
)

/* 切换工具后记住选择 */
watch(activeId, (id) => localStorage.setItem(STORAGE_KEYS.toolboxActiveTool, id))

/* 停用后离开工具页 */
watch(
  () => appCenter.stateOf('toolbox').enabled,
  (enabled) => {
    if (!enabled) {
      void router.replace('/apps/installed')
    }
  }
)

onMounted(async () => {
  await appCenter.ensureLoaded()
  const state = appCenter.stateOf('toolbox')
  if (!state.installed) {
    void router.replace('/apps/market')
    return
  }
  if (!state.enabled) {
    void router.replace('/apps/installed')
  }
})
</script>

<template>
  <div class="toolbox-app">
    <ToolboxNav :active-id="activeId" @select="activeId = $event" />
    <main class="toolbox-main">
      <ToolPanel :tool="activeTool">
        <KeepAlive>
          <component :is="activeTool.component" />
        </KeepAlive>
      </ToolPanel>
    </main>
  </div>
</template>

<style scoped lang="scss">
.toolbox-app {
  height: 100%;
  display: flex;
  overflow: hidden;
  background: var(--desk-bg);
}

.toolbox-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
</style>

<style lang="scss">
@use '../styles/toolbox.scss';
</style>
