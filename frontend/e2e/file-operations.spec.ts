import { test, expect } from './fixtures'
import { docText, typeInEditor } from './helpers'
import { setupFakePlatform, emitMenuEvent, emitFileDrop, writtenFiles } from './platform-fake'

test.describe('ファイルを開く', () => {
  test('ドロップされたファイルを開いてパスを表示する', async ({ page }) => {
    await setupFakePlatform(page, { files: { '/notes/dropped.md': '# Dropped file' } })
    await page.goto('/')

    await emitFileDrop(page, ['/notes/dropped.md'])

    await expect(page.getByText('/notes/dropped.md')).toBeVisible()
    await expect.poll(() => docText(page)).toBe('# Dropped file')
  })

  test('menu-openで選ばれたファイルを開く', async ({ page }) => {
    await setupFakePlatform(page, {
      openPath: '/notes/picked.md',
      files: { '/notes/picked.md': '# Picked file' },
    })
    await page.goto('/')

    await emitMenuEvent(page, 'menu-open')

    await expect(page.getByText('/notes/picked.md')).toBeVisible()
    await expect.poll(() => docText(page)).toBe('# Picked file')
  })

  test('ダイアログがキャンセルされたら何も開かない', async ({ page }) => {
    await setupFakePlatform(page, { openPath: null })
    await page.goto('/')

    await emitMenuEvent(page, 'menu-open')

    await expect(page.getByText('Untitled')).toBeVisible()
  })
})

test.describe('ファイルを保存する', () => {
  test('パスが未設定ならダイアログで選んだ先に保存する', async ({ page }) => {
    await setupFakePlatform(page, { savePath: '/notes/new.md' })
    await page.goto('/')
    await typeInEditor(page, '# New note')

    await emitMenuEvent(page, 'menu-save')

    await expect(page.getByText('/notes/new.md')).toBeVisible()
    await expect
      .poll(() => writtenFiles(page).then((f) => f.map((x) => x.path)))
      .toContain('/notes/new.md')
  })

  test('保存ダイアログをキャンセルすると書き込まない', async ({ page }) => {
    await setupFakePlatform(page, { savePath: null })
    await page.goto('/')
    await typeInEditor(page, '# New note')

    await emitMenuEvent(page, 'menu-save')

    await expect(page.getByText('Untitled')).toBeVisible()
    expect((await writtenFiles(page)).length).toBe(0)
  })

  test('開いたファイルはそのパスに保存する', async ({ page }) => {
    await setupFakePlatform(page, { files: { '/notes/existing.md': '# Existing' } })
    await page.goto('/')
    await emitFileDrop(page, ['/notes/existing.md'])
    await expect(page.getByText('/notes/existing.md')).toBeVisible()

    await typeInEditor(page, ' edited')
    await emitMenuEvent(page, 'menu-save')

    await expect
      .poll(() => writtenFiles(page).then((f) => f.map((x) => x.path)))
      .toContain('/notes/existing.md')
  })
})
