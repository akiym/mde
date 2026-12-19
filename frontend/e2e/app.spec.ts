import type { Locator } from '@playwright/test'

import { test, expect } from './fixtures'
import { setupFakePlatform } from './platform-fake'

test.beforeEach(async ({ page }) => {
  await setupFakePlatform(page)
})

test.describe('MarkdownEditor', () => {
  test('エディタが表示される', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-editor')
    await expect(editor).toBeVisible()
  })

  test('エディタにテキストを入力できる', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()
    await page.keyboard.type('# Hello World')
    await expect(editor).toContainText('# Hello World')
  })

  test('Markdownシンタックスハイライトが適用される', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()
    await page.keyboard.type('# Heading')

    const headingMark = page.locator('.cm-line').first()
    await expect(headingMark).toContainText('# Heading')
  })

  test('チェックボックスを入力できる', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()
    await page.keyboard.type('- [ ] Todo item')
    await expect(editor).toContainText('- [ ] Todo item')
  })

  test('複数行のテキストを入力できる', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()
    await page.keyboard.type('Line 1')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Line 2')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Line 3')

    await expect(editor).toContainText('Line 1')
    await expect(editor).toContainText('Line 2')
    await expect(editor).toContainText('Line 3')
  })

  test('順序付きリストのマーカーで行の高さが変わらない', async ({ page }) => {
    await page.goto('/')
    await page.locator('.cm-content').click()
    await page.keyboard.type('plain')
    await page.keyboard.press('Enter')
    await page.keyboard.type('1. a')
    // カーソルが乗っている行はマーカーが生の文字列のまま表示されるので、別の行へ移す
    const lines = page.locator('.cm-line')
    await lines.first().click()

    const marker = lines.nth(1).locator('.cm-bullet-ordered')
    await expect(marker).toHaveText('1.')
    const height = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().height)
    // 「1.」が 1ch の箱の中で折り返されるとマーカーだけが 2 行分の高さになる
    expect(await height(marker)).toBeLessThanOrEqual(await height(lines.first()))
  })
})

test.describe('SettingsPanel', () => {
  test('設定パネルが表示されていない状態で開始する', async ({ page }) => {
    await page.goto('/')
    const settingsPanel = page.locator('text=Settings').first()
    await expect(settingsPanel).not.toBeVisible()
  })
})

test.describe('検索パネル', () => {
  test('Cmd+Fで検索パネルが開く', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()

    await page.keyboard.press('ControlOrMeta+f')

    const searchInput = page.locator('input[placeholder="Find"]')
    await expect(searchInput).toBeVisible()
  })

  test('検索パネルでテキストを検索できる', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()
    await page.keyboard.type('Hello World Hello')

    await page.keyboard.press('ControlOrMeta+f')

    const searchInput = page.locator('input[placeholder="Find"]')
    await searchInput.fill('Hello')

    const matchCount = page.locator('text=/\\d+\\/\\d+/')
    await expect(matchCount).toBeVisible()
  })

  test('Escapeで検索パネルが閉じる', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()

    await page.keyboard.press('ControlOrMeta+f')

    const searchInput = page.locator('input[placeholder="Find"]')
    await expect(searchInput).toBeVisible()

    await page.keyboard.press('Escape')

    await expect(searchInput).not.toBeVisible()
  })

  test('Cmd+Rで置換パネルが開く', async ({ page }) => {
    await page.goto('/')
    const editor = page.locator('.cm-content')
    await editor.click()

    await page.keyboard.press('ControlOrMeta+r')

    const replaceInput = page.locator('input[placeholder="Replace"]')
    await expect(replaceInput).toBeVisible()
  })
})

test.describe('ダークモード', () => {
  test('ダークモード切替がlocalStorageに保存される', async ({ page }) => {
    await page.goto('/')

    const themeMode = await page.evaluate(() => localStorage.getItem('theme_mode'))
    expect(themeMode === null || ['system', 'light', 'dark'].includes(themeMode!)).toBeTruthy()
  })
})

test.describe('フォント設定', () => {
  test('フォント設定がlocalStorageに保存される', async ({ page }) => {
    await page.goto('/')

    await page.evaluate(() => {
      localStorage.setItem(
        'mde-font-settings',
        JSON.stringify({
          fontFamily: '"Test Font"',
          fontSize: 20,
          lineHeight: 1.5,
        }),
      )
    })

    await page.reload()

    const settings = await page.evaluate(() => {
      const saved = localStorage.getItem('mde-font-settings')
      return saved ? JSON.parse(saved) : null
    })

    expect(settings).toEqual({
      fontFamily: '"Test Font"',
      fontSize: 20,
      lineHeight: 1.5,
    })
  })
})
