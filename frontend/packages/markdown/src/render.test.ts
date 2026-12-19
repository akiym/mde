import { describe, expect, it } from 'vitest'

import type { DecorationSource, Widget } from './model.ts'

import { h } from './h.ts'
import { preloadCodeLanguages } from './parser.ts'
import { hydrateCheckboxes, renderMarkdown, renderMarkdownSync } from './render.ts'

const BUF = '<img class="cm-widgetBuffer" aria-hidden="true">'
const inner = (html: string) =>
  html
    .replace(/^.*<div class="cm-content cm-lineWrapping">/s, '')
    .replace(/<\/div><\/div><\/div>$/, '')
const render = (doc: string, plugins: DecorationSource[]) =>
  inner(renderMarkdownSync(doc, { plugins }).html)
const w = (key: string): Widget => ({ key, render: () => h('span', { class: key }, key) })

describe('renderMarkdownSync の骨組み', () => {
  it('editor と同じ構造とクラスで包む', () => {
    expect(renderMarkdownSync('a', { plugins: [] }).html).toBe(
      '<div class="cm-editor mde-markdown mde-static"><div class="cm-scroller"><div class="cm-content cm-lineWrapping">' +
        '<div class="cm-line">a</div></div></div></div>',
    )
    expect(renderMarkdownSync('a', { plugins: [], dark: true }).html).toContain(
      'class="cm-editor mde-markdown mde-static mde-dark"',
    )
  })

  it('テキストをエスケープし、空行には <br> を出す', () => {
    expect(render('<b>\n\n&', [])).toBe(
      '<div class="cm-line">&lt;b&gt;</div><div class="cm-line"><br></div><div class="cm-line">&amp;</div>',
    )
  })
})

describe('line と mark', () => {
  it('line のクラスと attrs を .cm-line に付ける', () => {
    expect(render('a', [() => [{ kind: 'line', line: 1, class: 'x', attrs: { id: 'h1' } }]])).toBe(
      '<div class="cm-line x" id="h1">a</div>',
    )
  })

  it('mark の attrs を属性として出す。class と href が優先される', () => {
    expect(
      render('abc', [
        () => [
          {
            kind: 'mark',
            from: 1,
            to: 2,
            class: 'm',
            attrs: { 'data-x': '1', class: 'ignored', href: 'ignored' },
          },
        ],
      ]),
    ).toBe('<div class="cm-line">a<span class="m" data-x="1">b</span>c</div>')
  })

  it('attrs だけが違う隣り合う mark は別の要素になる', () => {
    expect(
      render('ab', [
        () => [
          { kind: 'mark', from: 0, to: 1, class: 'm', attrs: { 'data-x': '1' } },
          { kind: 'mark', from: 1, to: 2, class: 'm', attrs: { 'data-x': '2' } },
        ],
      ]),
    ).toBe(
      '<div class="cm-line"><span class="m" data-x="1">a</span><span class="m" data-x="2">b</span></div>',
    )
  })

  it('mark は span、href 付きは a になる', () => {
    expect(
      render('abc', [() => [{ kind: 'mark', from: 1, to: 2, class: 'm', href: 'https://x' }]]),
    ).toBe('<div class="cm-line">a<a class="m" href="https://x">b</a>c</div>')
  })

  it('入れ子の mark は後の source が外側になり、内側の範囲では外側を閉じて開き直す', () => {
    const outer: DecorationSource = () => [{ kind: 'mark', from: 0, to: 3, class: 'o' }]
    const innerMark: DecorationSource = () => [{ kind: 'mark', from: 1, to: 2, class: 'i' }]
    expect(render('abc', [outer, innerMark])).toBe(
      '<div class="cm-line"><span class="o">a</span><span class="i"><span class="o">b</span></span><span class="o">c</span></div>',
    )
  })

  it('部分的に重なる mark は閉じて開き直す', () => {
    const a: DecorationSource = () => [{ kind: 'mark', from: 0, to: 2, class: 'a' }]
    const b: DecorationSource = () => [{ kind: 'mark', from: 1, to: 3, class: 'b' }]
    expect(render('xyz', [a, b])).toBe(
      '<div class="cm-line"><span class="a">x</span><span class="b"><span class="a">y</span>z</span></div>',
    )
  })

  it('同じ source で終わりが同じ mark は先に始まる方が外側', () => {
    const src: DecorationSource = () => [
      { kind: 'mark', from: 1, to: 3, class: 'late' },
      { kind: 'mark', from: 0, to: 3, class: 'early' },
    ]
    expect(render('xyz', [src])).toBe(
      '<div class="cm-line"><span class="early">x<span class="late">yz</span></span></div>',
    )
  })

  it('同じ source の mark は後に終わる方が外側', () => {
    const src: DecorationSource = () => [
      { kind: 'mark', from: 0, to: 2, class: 'early' },
      { kind: 'mark', from: 1, to: 3, class: 'late' },
    ]
    expect(render('xyz', [src])).toBe(
      '<div class="cm-line"><span class="early">x</span><span class="late"><span class="early">y</span>z</span></div>',
    )
  })
})

describe('replace と widget', () => {
  it('widget 無しの replace は空の span になり、内容として数える', () => {
    expect(render('# a', [() => [{ kind: 'replace', from: 0, to: 2 }]])).toBe(
      `<div class="cm-line">${BUF}<span></span>${BUF}a</div>`,
    )
    expect(render('# ', [() => [{ kind: 'replace', from: 0, to: 2 }]])).toBe(
      `<div class="cm-line">${BUF}<span></span>${BUF}</div>`,
    )
  })

  it('replace widget の前後に widgetBuffer を置く', () => {
    expect(render('a*b*c', [() => [{ kind: 'replace', from: 1, to: 4, widget: w('W') }]])).toBe(
      `<div class="cm-line">a${BUF}<span class="W">W</span>${BUF}c</div>`,
    )
  })

  it('同じ範囲の replace は先の source が勝つ', () => {
    const first: DecorationSource = () => [{ kind: 'replace', from: 0, to: 1, widget: w('F') }]
    const second: DecorationSource = () => [{ kind: 'replace', from: 0, to: 1, widget: w('S') }]
    expect(render('a', [first, second])).toBe(
      `<div class="cm-line">${BUF}<span class="F">F</span>${BUF}</div>`,
    )
  })

  it('replace の中に始まる装飾は捨てる', () => {
    const outer: DecorationSource = () => [{ kind: 'replace', from: 0, to: 3, widget: w('O') }]
    const inside: DecorationSource = () => [
      { kind: 'replace', from: 1, to: 2, widget: w('I') },
      { kind: 'mark', from: 1, to: 2, class: 'm' },
      { kind: 'widget', pos: 2, side: 1, widget: w('P') },
    ]
    expect(render('abc', [outer, inside])).toBe(
      `<div class="cm-line">${BUF}<span class="O">O</span>${BUF}</div>`,
    )
  })

  it('replace の中に始まる mark は replace の後ろのテキストに掛かる', () => {
    const src: DecorationSource = () => [
      { kind: 'replace', from: 0, to: 2 },
      { kind: 'mark', from: 1, to: 3, class: 'm' },
    ]
    expect(render('# T', [src])).toBe(
      `<div class="cm-line">${BUF}<span></span>${BUF}<span class="m">T</span></div>`,
    )
  })

  it('行をまたぐ replace は前後のテキストと同じ行になる', () => {
    expect(
      render('a\n|x|\n|-|\nb', [() => [{ kind: 'replace', from: 2, to: 9, widget: w('T') }]]),
    ).toBe(
      `<div class="cm-line">a</div><div class="cm-line">${BUF}<span class="T">T</span>${BUF}</div><div class="cm-line">b</div>`,
    )
    expect(
      render('a |x|\n|-| b', [() => [{ kind: 'replace', from: 2, to: 9, widget: w('T') }]]),
    ).toBe(`<div class="cm-line">a ${BUF}<span class="T">T</span>${BUF} b</div>`)
  })

  it('side 1 の point widget は前にだけ、side 0 / -1 は後ろにだけ buffer を置く', () => {
    expect(render('ab', [() => [{ kind: 'widget', pos: 1, side: 1, widget: w('P') }]])).toBe(
      `<div class="cm-line">a${BUF}<span class="P">P</span>b</div>`,
    )
    expect(render('ab', [() => [{ kind: 'widget', pos: 1, side: 0, widget: w('P') }]])).toBe(
      `<div class="cm-line">a<span class="P">P</span>${BUF}b</div>`,
    )
  })

  it('隣り合う同じ側の point widget の間には buffer を置かない', () => {
    expect(
      render('a', [
        () => [
          { kind: 'widget', pos: 0, side: 1, widget: w('P') },
          { kind: 'widget', pos: 0, side: 1, widget: w('Q') },
        ],
      ]),
    ).toBe(`<div class="cm-line">${BUF}<span class="P">P</span><span class="Q">Q</span>a</div>`)
  })

  it('widget は掛かっている mark の中に置く', () => {
    const src: DecorationSource = () => [
      { kind: 'mark', from: 0, to: 3, class: 'm' },
      { kind: 'replace', from: 1, to: 2, widget: w('W') },
    ]
    expect(render('abc', [src])).toBe(
      `<div class="cm-line"><span class="m">a${BUF}<span class="W">W</span>${BUF}c</span></div>`,
    )
  })

  it('replace と同じ位置に始まる、または終わる mark は widget を包まない', () => {
    const replace = { kind: 'replace', from: 1, to: 2, widget: w('W') } as const
    expect(render('abc', [() => [{ kind: 'mark', from: 1, to: 3, class: 'm' }, replace]])).toBe(
      `<div class="cm-line">a${BUF}<span class="W">W</span>${BUF}<span class="m">c</span></div>`,
    )
    expect(render('abc', [() => [{ kind: 'mark', from: 0, to: 2, class: 'm' }, replace]])).toBe(
      `<div class="cm-line"><span class="m">a</span>${BUF}<span class="W">W</span>${BUF}c</div>`,
    )
  })

  it('widget を包むのは widget と同じか後の source の mark だけ', () => {
    const mark: DecorationSource = () => [{ kind: 'mark', from: 0, to: 3, class: 'm' }]
    const point: DecorationSource = () => [{ kind: 'widget', pos: 1, side: 1, widget: w('P') }]
    expect(render('abc', [mark, point])).toBe(
      `<div class="cm-line"><span class="m">a</span>${BUF}<span class="P">P</span><span class="m">bc</span></div>`,
    )
    expect(render('abc', [point, mark])).toBe(
      `<div class="cm-line"><span class="m">a${BUF}<span class="P">P</span>bc</span></div>`,
    )
  })

  it('<br> の規則: 行の直下の末尾が side 1 の point widget なら出す、replace widget なら出さない、文字も replace も無ければ出す', () => {
    expect(render('a', [() => [{ kind: 'widget', pos: 1, side: 1, widget: w('P') }]])).toBe(
      `<div class="cm-line">a${BUF}<span class="P">P</span><br></div>`,
    )
    expect(render('a', [() => [{ kind: 'replace', from: 0, to: 1, widget: w('R') }]])).toBe(
      `<div class="cm-line">${BUF}<span class="R">R</span>${BUF}</div>`,
    )
    expect(render('', [() => [{ kind: 'widget', pos: 0, side: 1, widget: w('P') }]])).toBe(
      `<div class="cm-line">${BUF}<span class="P">P</span><br></div>`,
    )
    expect(
      render('ab\ncd', [
        () => [
          { kind: 'mark', from: 0, to: 5, class: 'm' },
          { kind: 'widget', pos: 2, side: 1, widget: w('P') },
        ],
      ]),
    ).toBe(
      `<div class="cm-line"><span class="m">ab${BUF}<span class="P">P</span></span></div><div class="cm-line"><span class="m">cd</span></div>`,
    )
  })

  it('CRLF は editor と同じく 1 つの改行として扱う', () => {
    expect(render('a\r\nb', [])).toBe('<div class="cm-line">a</div><div class="cm-line">b</div>')
  })
})

describe('既定の plugin', () => {
  it('見出し、リスト、チェックボックスを editor と同じ markup で出す', () => {
    const html = renderMarkdownSync('# T\n- [ ] a').html
    expect(html).toContain(
      `<div class="cm-line cm-heading-1">${BUF}<span></span>${BUF}<span class="mde-tok-heading1">T</span></div>`,
    )
    expect(html).toContain('<span class="cm-bullet-marker">•</span>')
    expect(html).toContain('<input type="checkbox" class="cm-markdown-checkbox"')
  })

  it('headingIds で見出しに id を付け、headings を返す', () => {
    const { html, headings } = renderMarkdownSync('# A\ntext\n## B c', {
      headingIds: (i) => `h-${i}`,
    })
    expect(headings).toEqual([
      { level: 1, text: 'A', id: 'h-0' },
      { level: 2, text: 'B c', id: 'h-1' },
    ])
    expect(html).toContain('<div class="cm-line cm-heading-1" id="h-0">')
    expect(html).toContain('<div class="cm-line cm-heading-2" id="h-1">')
  })

  it('headings の text は見出しの本文だけにする（引用やリストの記号、閉じの #、下線を含めない）', () => {
    const doc = [
      '> 引用の見出し',
      '> ===',
      '',
      '- リストの見出し',
      '  ---',
      '',
      '# #',
      '',
      '複数行の',
      'setext 見出し',
      '---',
      '',
      '## 閉じ付き ##',
    ].join('\n')
    expect(renderMarkdownSync(doc).headings.map((h) => [h.level, h.text])).toEqual([
      [1, '引用の見出し'],
      [2, 'リストの見出し'],
      [1, ''],
      [2, '複数行の setext 見出し'],
      [2, '閉じ付き'],
    ])
  })

  it('フロントマターは水平線や見出しにせず、コードのように描く', () => {
    const { html, headings } = renderMarkdownSync('---\ntitle: x\ntags: [a, b]\n---\n# 本文')
    expect(html).not.toContain('cm-horizontal-rule')
    expect(html).not.toContain('cm-heading-2')
    expect(html).not.toContain('mde-tok-link')
    expect(html).toContain('<div class="cm-line cm-code-fence-line">')
    expect(headings.map((h) => h.text)).toEqual(['本文'])
  })

  it('コードフェンスの言語を前読みしてから描く', async () => {
    const { html } = await renderMarkdown('```js\nconst a = 1\n```')
    expect(html).toContain('mde-tok-keyword')
  })

  it('例外を投げない', async () => {
    await expect(renderMarkdown('```mermaid\n%%%%\n```\n$$\n\\frac\n$$')).resolves.toBeDefined()
  })
})

describe('hydrateCheckboxes', () => {
  it('data-indeterminate の input を indeterminate にする', () => {
    const root = document.createElement('div')
    root.innerHTML = renderMarkdownSync('- [-] a').html
    hydrateCheckboxes(root)
    expect(root.querySelector('input')!.indeterminate).toBe(true)
  })
})

describe('コードフェンスの言語', () => {
  it('text のフェンスは LaTeX に当てず、本文に色を付けない', async () => {
    const doc = '```text\n50% done\n```'
    await preloadCodeLanguages(doc)
    expect(renderMarkdownSync(doc).html).toContain(
      '<div class="cm-line cm-code-fence-line"><span class="mde-tok-monospace">50% done</span></div>',
    )
  })
})
