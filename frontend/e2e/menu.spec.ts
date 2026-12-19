import { test, expect } from './fixtures'
import { docText, typeInEditor } from './helpers'
import { setupFakePlatform, emitMenuEvent } from './platform-fake'

test.beforeEach(async ({ page }) => {
  await setupFakePlatform(page)
  await page.goto('/')
})

test.describe('サイドバー', () => {
  test('menu-toggle-sidebarで開閉する', async ({ page }) => {
    const openFolder = page.getByRole('button', { name: 'Open Folder...' })
    await expect(openFolder).toHaveCount(0)

    await emitMenuEvent(page, 'menu-toggle-sidebar')
    await expect(openFolder).toBeVisible()

    await emitMenuEvent(page, 'menu-toggle-sidebar')
    await expect(openFolder).toHaveCount(0)
  })

  test('開閉状態がlocalStorageに保存される', async ({ page }) => {
    await emitMenuEvent(page, 'menu-toggle-sidebar')
    await expect(page.getByRole('button', { name: 'Open Folder...' })).toBeVisible()

    const stored = await page.evaluate(() => localStorage.getItem('mde-sidebar-open_main'))
    expect(stored).toBe('true')
  })
})

test.describe('設定パネル', () => {
  test('menu-settingsで開き、Escapeで閉じる', async ({ page }) => {
    await emitMenuEvent(page, 'menu-settings')
    const heading = page.getByRole('heading', { name: 'Settings' })
    await expect(heading).toBeVisible()

    await page.keyboard.press('Escape')

    await expect(heading).toHaveCount(0)
  })
})

test.describe('プレゼンテーションモード', () => {
  test('menu-presentationで開き、矢印でページを送る', async ({ page }) => {
    await typeInEditor(page, '# A')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('---')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('# B')

    await emitMenuEvent(page, 'menu-presentation')
    await expect(page.getByText('1 / 2')).toBeVisible()

    await page.keyboard.press('ArrowRight')
    await expect(page.getByText('2 / 2')).toBeVisible()

    await page.keyboard.press('ArrowLeft')
    await expect(page.getByText('1 / 2')).toBeVisible()
  })

  test('もう一度menu-presentationで通常表示に戻る', async ({ page }) => {
    await emitMenuEvent(page, 'menu-presentation')
    await expect(page.getByText('1 / 1')).toBeVisible()

    await emitMenuEvent(page, 'menu-presentation')

    await expect(page.getByText('1 / 1')).toHaveCount(0)
  })
})

test.describe('エディタのメニュー操作', () => {
  test('menu-saveでファイル名が決まっていなければ保存ダイアログを使う', async ({ page }) => {
    await typeInEditor(page, 'body')

    await emitMenuEvent(page, 'menu-save')

    // 保存先が選ばれなかったので、パスは未設定のまま
    await expect(page.getByText('Untitled')).toBeVisible()
    expect(await docText(page)).toBe('body')
  })
})
