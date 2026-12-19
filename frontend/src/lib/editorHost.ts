import type { EditorHost } from '@akiym/mde-editor'

import { platform } from '../platform'

/** Wails 版のホスト。URL は OS のブラウザで開き、画像は Go の /local-file 経由で配信する */
export const platformEditorHost: EditorHost = {
  openUrl(url) {
    void platform.shell.openUrl(url)
  },
  imageUrl(absolutePath) {
    return platform.assets.fileUrl(absolutePath)
  },
  attachSaveSvgMenu(el, getSvg) {
    return platform.contextMenu.attachSaveSvgMenu(el, getSvg)
  },
}
