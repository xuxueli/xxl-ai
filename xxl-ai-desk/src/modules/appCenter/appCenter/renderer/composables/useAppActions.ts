/*
 * 应用卡片操作：安装 / 卸载 / 启用 / 设置 / 打开，我的应用与应用市场共用。
 * @author xuxueli 2026-11-29
 */

import { computed, ref, type Component } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { t } from '@modules/common/renderer/i18n'
import { appSettingsOf } from '../appSettings'
import { useAppCenterStore, type AppItem } from '../store'

export function useAppActions() {
  const router = useRouter()
  const store = useAppCenterStore()
  const busyId = ref('')
  const settingsVisible = ref(false)
  const settingsAppId = ref('')

  /* 当前应用设置面板组件：由应用设置注册表提供 */
  const settingsComponent = computed<Component | undefined>(() =>
    settingsAppId.value ? appSettingsOf(settingsAppId.value) : undefined
  )

  /* 错误对象 → 可读文本 */
  function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }

  /* 安装应用：建设中应用按钮不可点击，此处仅做兜底防御 */
  async function install(app: AppItem): Promise<void> {
    if (app.availability === 'building') {
      ElMessage.info(t('appCenter.buildingTip', [t(app.titleKey)]))
      return
    }
    busyId.value = app.id
    try {
      await store.install(app.id)
      ElMessage.success(t('appCenter.installSuccess', [t(app.titleKey)]))
    } catch (installError) {
      ElMessage.error(messageOf(installError))
    } finally {
      busyId.value = ''
    }
  }

  /* 卸载应用：确认后从已安装列表移除 */
  async function uninstall(app: AppItem): Promise<void> {
    try {
      await ElMessageBox.confirm(
        t('appCenter.uninstallConfirm', [t(app.titleKey)]),
        t('appCenter.uninstall'),
        {
          type: 'warning',
          confirmButtonText: t('common.confirm'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
    busyId.value = app.id
    try {
      await store.uninstall(app.id)
      ElMessage.success(t('appCenter.uninstallSuccess', [t(app.titleKey)]))
    } catch (uninstallError) {
      ElMessage.error(messageOf(uninstallError))
    } finally {
      busyId.value = ''
    }
  }

  /* 切换启用状态 */
  async function toggle(app: AppItem, value: boolean | string | number): Promise<void> {
    busyId.value = app.id
    try {
      await store.setEnabled(app.id, Boolean(value))
    } catch (toggleError) {
      ElMessage.error(messageOf(toggleError))
    } finally {
      busyId.value = ''
    }
  }

  /* 打开应用：未启用或未登记路径时不可打开 */
  function open(app: AppItem): void {
    if (app.enabled && app.path) {
      void router.push(app.path)
    }
  }

  /* 打开应用设置：按注册表取对应组件 */
  function openSettings(app: AppItem): void {
    if (!appSettingsOf(app.id)) {
      return
    }
    settingsAppId.value = app.id
    settingsVisible.value = true
  }

  return {
    store,
    busyId,
    settingsVisible,
    settingsComponent,
    install,
    uninstall,
    toggle,
    open,
    openSettings
  }
}
