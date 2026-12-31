/*
 * Computer Use 主进程公共出口。
 * @author xuxueli 2026-12-31
 */

export { performTrackedComputerAction } from './computerService'
export {
  disposeComputerOverlay,
  hideAllComputerOverlays,
  hideComputerOverlay,
  setComputerOverlayAnchorWindowProvider,
  setComputerOverlayStopHandler
} from './overlayService'
