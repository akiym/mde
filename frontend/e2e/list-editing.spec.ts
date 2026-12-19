import { test, expect } from './fixtures'
import { cursorHead, docText, pointAt, typeInEditor } from './helpers'
import { setupFakePlatform } from './platform-fake'

test.beforeEach(async ({ page }) => {
  await setupFakePlatform(page)
  await page.goto('/')
})

test.describe('リスト編集', () => {
  test('Enterでリストマーカーを引き継ぐ', async ({ page }) => {
    await typeInEditor(page, '- first')
    await page.keyboard.press('Enter')
    await page.keyboard.type('second')

    expect(await docText(page)).toBe('- first\n- second')
  })

  test('空のリストアイテムでEnterを押すとマーカーを消す', async ({ page }) => {
    await typeInEditor(page, '- first')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')

    expect(await docText(page)).toBe('- first\n')
  })

  test('Tabでインデントし、Shift+Tabで戻す', async ({ page }) => {
    await typeInEditor(page, '- first')
    await page.keyboard.press('Enter')
    await page.keyboard.type('second')

    await page.keyboard.press('Tab')
    expect(await docText(page)).toBe('- first\n  - second')

    await page.keyboard.press('Shift+Tab')
    expect(await docText(page)).toBe('- first\n- second')
  })

  test('空のチェックボックス行のTabはチェックボックスを外してインデントする', async ({ page }) => {
    await typeInEditor(page, '- [ ] ')
    await page.keyboard.press('Tab')

    expect(await docText(page)).toBe('  - ')
  })

  test('本文のあるチェックボックス行のTabはチェックボックスを保つ', async ({ page }) => {
    await typeInEditor(page, '- [ ] task')
    await page.keyboard.press('Tab')

    expect(await docText(page)).toBe('  - [ ] task')
  })

  test('チェックボックス行の本文をクリックするとその位置にカーソルが置かれる', async ({ page }) => {
    await typeInEditor(page, '- [ ] hello world task')
    await page.keyboard.press('Enter')
    await page.keyboard.type('next')

    // 1 行目にカーソルが無い間はチェックボックスが描かれている。その状態で "world" の先頭をクリックする
    const col = '- [ ] hello '.length
    const point = await pointAt(page, 1, col)
    await page.mouse.click(point.x, point.y)

    expect(await cursorHead(page)).toBe(col)
  })
})

test.describe('リストの折りたたみ', () => {
  test('子を持つ行を折りたたむと子が隠れる', async ({ page }) => {
    await typeInEditor(page, '- parent')
    await page.keyboard.press('Enter')
    await page.keyboard.type('child')
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowUp')

    await page.keyboard.press('ControlOrMeta+-')

    await expect(page.locator('.cm-line')).toHaveCount(1)
  })

  test('折りたたんだ行を展開すると子が戻る', async ({ page }) => {
    await typeInEditor(page, '- parent')
    await page.keyboard.press('Enter')
    await page.keyboard.type('child')
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ControlOrMeta+-')

    await page.keyboard.press('ControlOrMeta+=')

    await expect(page.locator('.cm-line')).toHaveCount(2)
  })
})
