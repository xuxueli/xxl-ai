<script setup lang="ts">
/*
 * 左侧常驻导航图标栏：首页 / 扩展中心 / 应用中心 / 已启用应用，底部系统设置。
 * 悬浮时覆层展开为「图标 + 文案」，移出恢复仅图标宽度。
 * @author xuxueli 2026-10-18
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SECTION_ENTRY, SECTION_ICON, sectionOfPath, type SectionKey } from '@renderer/shell/config/nav'
import { useAppCenterStore } from '@modules/appCenter/appCenter/renderer'
import { t } from '@renderer/shell/i18n'

const route = useRoute()
const router = useRouter()
const appCenter = useAppCenterStore()

/* 固定入口：顶部功能组 + 底部系统设置组 */
const TOP_ENTRIES: Array<{ key: Exclude<SectionKey, 'settings'>; labelKey: string }> = [
  { key: 'home', labelKey: 'chat.title' },
  { key: 'bot', labelKey: 'bot.title' },
  { key: 'schedule', labelKey: 'schedule.title' },
  { key: 'plugin', labelKey: 'plugin.title' },
  { key: 'apps', labelKey: 'appCenter.title' }
]
const BOTTOM_ENTRIES: Array<{ key: SectionKey; labelKey: string }> = [
  { key: 'settings', labelKey: 'settings.title' }
]

/* 已安装且已启用的应用入口 */
const appEntries = computed(() =>
  appCenter.apps
    .filter((app) => app.installed && app.enabled && app.availability === 'available' && app.path)
    .map((app) => ({
      key: app.id,
      labelKey: app.titleKey,
      icon: app.icon,
      iconScale: app.iconScale,
      path: app.path as string
    }))
)

/* 单个应用入口是否高亮：只匹配当前应用自身路径 */
function isAppActive(path: string): boolean {
  return route.path === path || route.path.startsWith(`${path}/`)
}

/* 是否处于某个应用页面 */
const appActive = computed(() =>
  appEntries.value.some((entry) => isAppActive(entry.path))
)

/* 当前所属板块 */
const section = computed(() => sectionOfPath(route.path))

/* 固定入口是否高亮：应用中心在子应用页面不重复高亮 */
function isFixedActive(key: SectionKey): boolean {
  if (key === 'apps') {
    return section.value === 'apps' && !appActive.value
  }
  return section.value === key
}

/* 切换固定板块：已在当前板块时保持子菜单常驻，否则跳转入口 */
function goSection(key: SectionKey): void {
  if (isFixedActive(key)) {
    return
  }
  void router.push(SECTION_ENTRY[key])
}

/* 切换应用入口：应用板块不展示外壳子菜单，点击只负责进入应用页 */
function goApp(path: string): void {
  if (route.path === path) {
    return
  }
  void router.push(path)
}
</script>

<template>
  <nav class="sidebar-rail">
    <div class="rail-surface">
      <div class="rail-top">
        <div class="rail-group">
          <button
            v-for="entry in TOP_ENTRIES"
            :key="entry.key"
            class="rail-btn"
            :class="{ active: isFixedActive(entry.key) }"
            :aria-label="t(entry.labelKey)"
            @click="goSection(entry.key)"
          >
            <el-icon class="rail-btn-icon"><component :is="SECTION_ICON[entry.key]" /></el-icon>
            <span class="rail-btn-label">{{ t(entry.labelKey) }}</span>
          </button>
        </div>

        <!-- 应用类入口：与固定入口用细线分隔，无应用时不展示 -->
        <template v-if="appEntries.length > 0">
          <div class="rail-divider" role="separator"></div>
          <div class="rail-group">
            <button
              v-for="entry in appEntries"
              :key="entry.key"
              class="rail-btn"
              :class="{ active: isAppActive(entry.path) }"
              :aria-label="t(entry.labelKey)"
              @click="goApp(entry.path)"
            >
              <el-icon
                class="rail-btn-icon"
                :style="entry.iconScale ? { transform: `scale(${entry.iconScale})` } : undefined"
              >
                <component :is="entry.icon" />
              </el-icon>
              <span class="rail-btn-label">{{ t(entry.labelKey) }}</span>
            </button>
          </div>
        </template>
      </div>

      <div class="rail-group">
        <button
          v-for="entry in BOTTOM_ENTRIES"
          :key="entry.key"
          class="rail-btn"
          :class="{ active: isFixedActive(entry.key) }"
          :aria-label="t(entry.labelKey)"
          @click="goSection(entry.key)"
        >
          <el-icon class="rail-btn-icon"><component :is="SECTION_ICON[entry.key]" /></el-icon>
          <span class="rail-btn-label">{{ t(entry.labelKey) }}</span>
        </button>
      </div>
    </div>
  </nav>
</template>

<style scoped lang="scss">
/* 常驻图标栏：外层固定占位，悬浮时由覆层向右展开，不挤压右侧内容 */
.sidebar-rail {
  flex-shrink: 0;
  width: var(--desk-rail-width);
  position: relative;
  z-index: 20;
}

.rail-surface {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: var(--desk-rail-width);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: stretch;
  padding: 8px 4px;
  background: var(--desk-surface-chrome);
  overflow: hidden;
  /* 裁掉上下与左侧阴影，仅保留右侧投影 */
  clip-path: inset(0 -48px 0 0);
  transition:
    width var(--desk-motion-fast) ease,
    box-shadow var(--desk-motion-fast) ease;
}

.sidebar-rail:hover .rail-surface {
  width: var(--desk-rail-expanded-width);
  /* 仅右侧投影，强化覆层与内容的层级区分 */
  box-shadow: 6px 0 18px color-mix(in srgb, var(--theme-shadow) 25%, transparent);
}

.rail-top {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rail-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* 应用类入口分隔线：短横线，避免与图标同宽造成视觉噪声 */
.rail-divider {
  height: 1px;
  margin: 0 6px;
  background: var(--desk-divider);
}

/* 图标按钮：图标位置固定，展开时右侧补出文案 */
.rail-btn {
  width: 100%;
  height: 36px;
  padding: 0 9px;
  border: none;
  border-radius: var(--desk-radius-md);
  background: transparent;
  color: var(--desk-text-secondary);
  font-family: inherit;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  -webkit-app-region: no-drag;
  transition:
    background var(--desk-motion-fast) ease,
    color var(--desk-motion-fast) ease;
}

.rail-btn-icon {
  flex-shrink: 0;
  font-size: var(--desk-icon-lg);
}

.rail-btn-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  font-size: var(--desk-font-base);
  opacity: 0;
  transition: opacity var(--desk-motion-fast) ease;
}

.sidebar-rail:hover .rail-btn-label {
  opacity: 1;
}

.rail-btn:hover {
  background: var(--desk-primary-soft);
  color: var(--desk-text);
}

.rail-btn.active {
  background: var(--desk-selected-bg);
  color: var(--desk-primary);
}
</style>
