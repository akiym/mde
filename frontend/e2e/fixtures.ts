import type { Page } from '@playwright/test'

import { test as base, expect } from '@playwright/test'

/** data: / blob: / about: のような、ネットワークに出ない URL か */
function isLocal(url: string, origin: string): boolean {
  const parsed = new URL(url)
  return !/^(https?|wss?):$/.test(parsed.protocol) || parsed.origin === origin
}

/**
 * アプリの origin 以外へのリクエストを止め、出ていたらテストを落とす。
 * 本番は CSP が塞ぐが、dev と e2e には CSP が無いので、依存ライブラリが埋め込む
 * Web フォントなどの外部参照はここで初めて見える
 */
export const test = base.extend<{ page: Page }>({
  page: async ({ page, baseURL }, run) => {
    const origin = new URL(baseURL!).origin
    const external = new Set<string>()
    await page.route(
      (url) => !isLocal(url.href, origin),
      (route) => {
        external.add(route.request().url())
        return route.abort()
      },
    )
    await run(page)
    expect([...external], 'アプリの origin 以外へリクエストが出た').toEqual([])
  },
})

export { expect }
