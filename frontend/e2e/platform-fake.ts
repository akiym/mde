import type { Page } from '@playwright/test'

import type { FakePlatformConfig } from '../src/platform/fake'
import type { MenuEvent } from '../src/platform/types'

export type { FakePlatformConfig }

/** アプリの読み込み前に fake プラットフォームの初期設定を置く */
export async function setupFakePlatform(page: Page, config: FakePlatformConfig = {}) {
  await page.addInitScript((config: FakePlatformConfig) => {
    window.__MDE_FAKE_CONFIG__ = config
  }, config)
}

/** Go 側がやるのと同じようにメニューイベントを届ける */
export async function emitMenuEvent(page: Page, event: MenuEvent) {
  await page.evaluate((name) => window.__mde!.emitMenu(name), event)
}

export async function emitFileDrop(page: Page, paths: string[]) {
  await page.evaluate((paths) => window.__mde!.emitFileDrop(paths), paths)
}

export function writtenFiles(page: Page) {
  return page.evaluate(() => window.__mde!.writtenFiles)
}
