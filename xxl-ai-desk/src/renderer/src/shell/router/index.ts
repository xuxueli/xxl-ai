/*
* 桌面端路由：hash 模式，含对话页、设置页与兜底重定向
*/
import { createRouter, createWebHashHistory } from 'vue-router'
import type { Component } from 'vue'
import { NAV_SECTIONS } from '@renderer/shell/config/nav'

/* 扩展中心子页组件映射：路由项由导航配置统一生成，新增子页只改 nav + 此映射 */
const PLUGIN_PAGES: Record<string, () => Promise<{ default: Component }>> = {
  mcp: () => import('@modules/plugin/mcp/renderer/pages/index.vue'),
  skill: () => import('@modules/plugin/skill/renderer/pages/index.vue'),
  builtin: () => import('@modules/plugin/tool/renderer/pages/index.vue'),
  knowledge: () => import('@modules/plugin/knowledge/renderer/pages/index.vue'),
  memory: () => import('@modules/plugin/memory/renderer/pages/index.vue'),
  agent: () => import('@modules/plugin/agent/renderer/pages/agents/index.vue')
}

/* 桌面端使用 hash 路由，兼容 file:// 加载 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'chat',
      component: () => import('@modules/chat/renderer/pages/index.vue')
    },
    {
      path: '/bot',
      redirect: '/bot/chat'
    },
    {
      path: '/bot/chat',
      name: 'bot-chat',
      component: () => import('@modules/bot/renderer/pages/chat/index.vue')
    },
    {
      path: '/bot/tasks',
      name: 'bot-tasks',
      component: () => import('@modules/bot/renderer/pages/tasks/index.vue')
    },
    {
      path: '/bot/config',
      name: 'bot-config',
      component: () => import('@modules/bot/renderer/pages/config/index.vue')
    },
    {
      path: '/schedule',
      redirect: '/schedule/tasks'
    },
    {
      path: '/schedule/tasks',
      name: 'schedule-tasks',
      component: () => import('@modules/schedule/renderer/pages/tasks.vue')
    },
    {
      path: '/schedule/logs',
      name: 'schedule-logs',
      component: () => import('@modules/schedule/renderer/pages/logs.vue')
    },
    {
      path: '/schedule/dispatch',
      name: 'schedule-dispatch',
      component: () => import('@modules/schedule/renderer/pages/dispatch.vue')
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@modules/settings/settings/renderer/pages/index.vue')
    },
    {
      path: '/apps',
      redirect: '/apps/installed'
    },
    {
      path: '/apps/installed',
      name: 'apps-installed',
      component: () => import('@modules/appCenter/appCenter/renderer/pages/installed.vue')
    },
    {
      path: '/apps/market',
      name: 'apps-market',
      component: () => import('@modules/appCenter/appCenter/renderer/pages/market.vue')
    },
    {
      path: '/apps/note',
      name: 'apps-note',
      component: () => import('@modules/appCenter/apps/note/renderer/pages/index.vue')
    },
    {
      path: '/apps/toolbox',
      name: 'apps-toolbox',
      component: () => import('@modules/appCenter/apps/toolbox/renderer/pages/index.vue')
    },
    {
      path: '/plugin',
      component: () => import('@modules/plugin/plugin/renderer/pages/index.vue'),
      redirect: NAV_SECTIONS.plugin.entryPath,
      children: NAV_SECTIONS.plugin.items
        .filter((item) => item.path && PLUGIN_PAGES[item.key])
        .map((item) => ({
          path: item.key,
          name: `plugin-${item.key}`,
          component: PLUGIN_PAGES[item.key]
        }))
    },
    {
      /* 未匹配路由兜底到对话首页 */
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ]
})

export default router
