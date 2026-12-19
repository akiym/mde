import { expect, test } from './fixtures'

// カーソルが離れて装飾に置き換わった行も、生の文字列の行と同じ高さにする。
// 高さが違うと、カーソルが行に出入りするたびに下の行が上下にずれる
const LINES = [
  'plain',
  '![alt](a.png) 画像',
  '![](https://example.com/a.png)',
  '- [ ] todo',
  '- [?] question',
  '$x^2$ と $\\frac{a}{b}$',
  '[link](https://example.com/) リンク',
  '[**太字** と `code`](https://example.com/) 書式付きのリンク',
  '---',
  '> 引用',
  '> ***',
  '1. 番号',
  '- 箇条書き',
  '`code` ==mark== **strong** ~~del~~',
  'https://example.com/url',
]

test('装飾した行の高さが本文の行と同じ', async ({ page }) => {
  await page.goto('/e2e/compare/index.html')
  await page.evaluate((doc) => window.mdeCompare.render(doc, false), LINES.join('\n'))
  const heights = await page
    .locator('#editor .cm-line')
    .evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().height))
  expect(heights).toEqual(LINES.map(() => heights[0]))
})

// overflow-x だけを auto にすると overflow-y も auto に計算される。KaTeX の行の箱は式の高さから
// はみ出すので、縦を止めていないと分数や総和のある式に縦のスクロールバーが出る
test('ディスプレイ数式は縦にスクロールしない', async ({ page }) => {
  await page.goto('/e2e/compare/index.html')
  await page.evaluate(
    (doc) => window.mdeCompare.render(doc, false),
    'a\n\n$$\n\\frac{a}{b} + \\sum_{i=0}^{n} i^2\n$$\n\nb',
  )
  const block = page.locator('#editor .cm-math-block')
  const { overflows, overflowY } = await block.evaluate((el) => ({
    overflows: el.scrollHeight > el.clientHeight,
    overflowY: getComputedStyle(el).overflowY,
  }))
  expect(overflows && ['auto', 'scroll'].includes(overflowY)).toBe(false)
})

// リストの見出しは文字の大きさを行クラスで決めている。カーソル行で行クラスが外れると文字が
// リストの外の見出しの大きさに戻り、行が高くなる
test('リストの見出しはカーソルが入っても行の高さが変わらない', async ({ page }) => {
  await page.goto('/e2e/compare/index.html')
  await page.evaluate(
    (doc) => window.mdeCompare.render(doc, false),
    '- # 見出し 1\n  - ## 見出し 2\n    - ### 見出し 3\n- 本文',
  )
  const lines = page.locator('#editor .cm-line')
  const heights = () =>
    lines.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  const before = await heights()
  for (let i = 0; i < 3; i++) {
    await lines.nth(i).click()
    await expect(lines.nth(i).locator('.cm-bullet-marker')).toHaveCount(0)
    expect(await heights()).toEqual(before)
  }
})
