import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { selectRange } from './helpers'

const BODY = ['本文 1', '本文 2', '本文 3', '本文 4']

async function render(page: Page, doc: string) {
  await page.goto('/e2e/compare/index.html')
  await page.evaluate((doc) => window.mdeCompare.render(doc, false), doc)
}

/** 選択の塗りのうち、行頭から始まるもの(選択の始点がある最初の 1 枚を除く)の左端 */
async function fillLefts(page: Page): Promise<number[]> {
  const layer = page.locator('#editor .cm-selectionLayer .cm-selectionBackground')
  await expect.poll(() => layer.count()).toBeGreaterThan(1)
  const rects = await layer.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect()).map(({ left, top }) => ({ left, top })),
  )
  rects.sort((a, b) => a.top - b.top)
  return rects.slice(1).map((rect) => rect.left)
}

// drawSelection は塗りの左端を、描画されている最初の行の padding と text-indent から全行ぶんまとめて決める。
// 見出しの余白がそこに乗ると、最初の行が見出しかどうかで塗り全体が左右に動く
test('複数行の選択の塗りの左端は最初の行の種類で変わらない', async ({ page }) => {
  const firstLines = ['# 見出し 1', '## 見出し 2', '### 見出し 3', '段落', '- リスト', '> 引用']
  const lefts: Record<string, number[]> = {}
  for (const first of firstLines) {
    const doc = [first, ...BODY].join('\n')
    await render(page, doc)
    await selectRange(page, first.length + 1, doc.length)
    lefts[first] = await fillLefts(page)
  }
  // 見出しを選択に含めて記法が表示された状態
  const doc = ['# 見出し 1', ...BODY].join('\n')
  await render(page, doc)
  await selectRange(page, 0, doc.length)
  lefts['# 見出し 1(記法を表示)'] = await fillLefts(page)

  const expected = lefts['段落'][0]
  for (const [first, values] of Object.entries(lefts)) {
    expect(values, first).toEqual(values.map(() => expected))
  }
  const bodyLeft = await page
    .locator('#editor .cm-line')
    .nth(1)
    .evaluate((line) => line.getBoundingClientRect().left)
  expect(expected).toBeLessThanOrEqual(bodyLeft)
})

test('見出しの罫線と本文の位置', async ({ page }) => {
  const long = '長い見出し '.repeat(40).trim()
  await render(page, [`# ${long}`, `## ${long}`, `### ${long}`, `> # ${long}`, '本文'].join('\n'))
  const lines = await page.locator('#editor .cm-line').evaluateAll((els) =>
    els.map((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node: Node | null = null
      while (walker.nextNode()) {
        if (walker.currentNode.textContent?.includes('長い見出し')) {
          node = walker.currentNode
          break
        }
      }
      const range = document.createRange()
      if (node) range.selectNodeContents(node)
      const rects = node ? [...range.getClientRects()] : []
      const style = getComputedStyle(el)
      return {
        left: el.getBoundingClientRect().left,
        border: parseFloat(style.borderLeftWidth),
        // 折り返した各行の文字の左端
        textLefts: [...new Set(rects.map((rect) => Math.round(rect.left * 100) / 100))],
        rows: new Set(rects.map((rect) => Math.round(rect.top))).size,
      }
    }),
  )
  const [h1, h2, h3, quoted, body] = lines
  expect([h1.border, h2.border, h3.border]).toEqual([4, 3, 2])
  for (const heading of [h1, h2, h3]) {
    expect(heading.left).toBe(body.left)
    expect(heading.rows).toBeGreaterThan(1)
    // 罫線と余白を合わせて 12px。折り返した行も 1 行目と同じ位置から始まり、罫線の下に潜らない
    expect(heading.textLefts).toEqual([heading.left + 12])
  }
  expect(quoted.rows).toBeGreaterThan(1)
  expect(quoted.textLefts).toHaveLength(1)
  expect(quoted.textLefts[0]).toBeGreaterThan(quoted.left + 12)
})
