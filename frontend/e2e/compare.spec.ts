import { expect, test } from './fixtures'

const CORPUS: Record<string, string> = {
  見出し:
    '# H1\n## H2\n### H3\n#### H4\n##### H5\n###### H6\n\nSetext\n======\n\nSetext 2\n--------',
  リスト:
    '- a\n- b\n  - c\n    - d\n1. one\n2. two\n   1. nested\n\n- [ ] todo\n- [x] done\n- [-] skipped\n- [?] question\n- [!] warning\n\n- ' +
    '折り返すリストの項目です。'.repeat(8) +
    '\n  1. ' +
    '入れ子の番号付きの折り返しです。'.repeat(6) +
    '\n\n> - [ ] 引用の中のチェックボックス\n> - 引用の中のリスト\n>   - 入れ子\n> 1. 番号付き\n> 2. ' +
    '引用の中で折り返すリストです。'.repeat(6),
  引用と罫線:
    '> quote\n> second\n>\n> after blank\n\n---\n\ntext\n\n***\n\n> ' +
    '折り返す引用の行です。'.repeat(8) +
    '\n> > ' +
    'ネストした引用の折り返しです。'.repeat(6),
  インライン: 'plain **strong** *em* ~~strike~~ ==mark== `code` **nested *em* here** `a**b**c`',
  リンク:
    '[text](https://example.com/) and https://example.com/path?q=1). and ![alt](https://example.com/a.png) and ![](img/b.png)',
  表: 'before\n| left | center | right |\n|:-----|:------:|------:|\n| 1 | 2 | 3 |\nafter',
  数式: 'inline $x^2 + y^2$ here\n\n$$\n\\int_0^1 f(x)\\,dx\n$$\n\ntail',
  mermaid: '```mermaid\ngraph TD\n  A[Start] --> B{Choice}\n  B -->|yes| C[Done]\n```',
  コード:
    '```ts\nconst a: number = 1\nfunction f() { return "s" }\n```\n\n```\nno language\n```\n\n    indented\n\n```nolang-xyz\nunknown\n```',
  空白: 'tab\there\ntrailing one \ntrailing two  \nend',
  折り返し:
    'long '.repeat(80) +
    '\n' +
    '日本語の長い文章を折り返すための文章です。'.repeat(8) +
    '\n' +
    'x'.repeat(200),
  空行: 'a\n\n\n\nb\n',
  行またぎの前後: 'a |x|y|\n|-|-|\n|1|2| b',
}

test.describe('editor と描画器の画素比較', () => {
  for (const [name, doc] of Object.entries(CORPUS)) {
    for (const dark of [false, true]) {
      test(`${name}${dark ? '(dark)' : ''}`, async ({ page }) => {
        await page.setViewportSize({ width: 800, height: 2400 })
        await page.goto('/e2e/compare/index.html')
        await page.evaluate(([d, k]) => window.mdeCompare.render(d, k), [doc, dark] as const)
        const editor = page.locator('#editor .cm-editor')
        const rendered = page.locator('#static .cm-editor')
        const shot = { animations: 'disabled' as const, caret: 'hide' as const }
        // 2 つの pane は同じ位置に重なっているので、撮る側だけを表示して順に撮る
        const ea = await editor.screenshot(shot)
        const a = await editor.boundingBox()
        await page.evaluate(() => window.mdeCompare.show('static'))
        const sb = await rendered.screenshot(shot)
        const b = await rendered.boundingBox()
        // 大きさが違って落ちるときも見比べられるよう、判定より先に添付する
        await test.info().attach('editor', { body: ea, contentType: 'image/png' })
        await test.info().attach('static', { body: sb, contentType: 'image/png' })
        expect(b?.width).toBe(a?.width)
        expect(b?.height).toBe(a?.height)
        expect(ea.equals(sb), '非フォーカスの editor と renderMarkdown の見た目が違う').toBe(true)
      })
    }
  }
})
