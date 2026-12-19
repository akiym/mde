import { test, expect } from './fixtures'
import { docText, typeInEditor } from './helpers'
import { setupFakePlatform } from './platform-fake'

test.beforeEach(async ({ page }) => {
  await setupFakePlatform(page)
  await page.goto('/')
})

test.describe('置換', () => {
  test('Replaceは一致を選択してから置き換える', async ({ page }) => {
    await typeInEditor(page, 'foo bar foo')

    await page.keyboard.press('ControlOrMeta+r')
    await page.getByPlaceholder('Find').fill('foo')
    await page.getByPlaceholder('Replace').fill('baz')
    const replaceButton = page.getByRole('button', { name: 'Replace', exact: true })

    // CodeMirror の replaceNext は、まだ一致を選択していなければ選択だけを行う
    await replaceButton.click()
    expect(await docText(page)).toBe('foo bar foo')

    await replaceButton.click()
    expect(await docText(page)).toBe('baz bar foo')
  })

  test('Replace Allですべての一致を置き換える', async ({ page }) => {
    await typeInEditor(page, 'foo bar foo')

    await page.keyboard.press('ControlOrMeta+r')
    await page.getByPlaceholder('Find').fill('foo')
    await page.getByPlaceholder('Replace').fill('baz')
    await page.getByRole('button', { name: 'Replace All' }).click()

    expect(await docText(page)).toBe('baz bar baz')
  })

  test('一致がない場合は置換ボタンが無効になる', async ({ page }) => {
    await typeInEditor(page, 'foo bar')

    await page.keyboard.press('ControlOrMeta+r')
    await page.getByPlaceholder('Find').fill('zzz')

    await expect(page.getByRole('button', { name: 'Replace', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Replace All' })).toBeDisabled()
  })
})
