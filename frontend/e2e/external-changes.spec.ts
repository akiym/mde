import { test, expect } from './fixtures'
import { docText } from './helpers'
import { setupFakePlatform, emitFileDrop } from './platform-fake'

test.describe('外部での変更', () => {
  test('開いているファイルが外で書き換えられたら読み込む', async ({ page }) => {
    await setupFakePlatform(page, { files: { '/notes/a.md': 'one' } })
    await page.goto('/')
    await emitFileDrop(page, ['/notes/a.md'])
    await expect.poll(() => docText(page)).toBe('one')
    await expect.poll(() => page.evaluate(() => window.__mde!.watchedFile)).toBe('/notes/a.md')

    await page.evaluate(() => window.__mde!.changeFileExternally('/notes/a.md', 'two'))

    await expect.poll(() => docText(page)).toBe('two')
  })
})
