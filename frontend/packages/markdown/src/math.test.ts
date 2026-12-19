import { describe, expect, it } from 'vitest'

import { toHTML } from './h.ts'
import { MathWidget, mathBlockSource, mathInlineSource } from './math.ts'
import { makeContext } from './test/context.ts'

describe('mathInlineSource', () => {
  it('$…$ を katex の widget にする', () => {
    const d = mathInlineSource(makeContext('a $x^2$ b'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect([d.from, d.to]).toEqual([2, 7])
    const html = toHTML(d.widget.render())
    expect(html.startsWith('<span class="cm-math-inline"><span class="katex">')).toBe(true)
  })

  it('閉じの $ の直後が数字なら数式にしない（金額の $ を数式にしない）', () => {
    // Pandoc と同じ規則。日本語の文では金額の間に空白が入らない
    expect(mathInlineSource(makeContext('価格は$100から$200です'))).toEqual([])
    expect(mathInlineSource(makeContext('$5,$10'))).toEqual([])
    expect(mathInlineSource(makeContext('$x$、$y$')).map((d) => d.kind)).toEqual([
      'replace',
      'replace',
    ])
  })

  it('閉じにならない $ を飛び越えて後ろの $ まで数式を伸ばさない', () => {
    const texs = (source: string) =>
      mathInlineSource(makeContext(source)).map((d) =>
        d.kind === 'replace' && d.widget instanceof MathWidget ? d.widget.tex : d,
      )
    expect(texs('$a$1 and $b$')).toEqual(['b'])
    expect(texs('$x$2 $y$')).toEqual(['y'])
    // エスケープした \$ は中身に含められる
    expect(texs('$\\$5$ と $a$')).toEqual(['\\$5', 'a'])
  })

  it('ブロック数式の中の $ は inline にしない', () => {
    expect(mathInlineSource(makeContext('$$\n$x$\n$$'))).toEqual([])
  })

  it('インラインコードの中とカーソル行は対象外', () => {
    expect(mathInlineSource(makeContext('`$x$`'))).toEqual([])
    expect(mathInlineSource(makeContext('$x$', { cursorLine: 1 }))).toEqual([])
  })
})

describe('mathBlockSource', () => {
  it('$$…$$ を displayMode の widget にする', () => {
    const d = mathBlockSource(makeContext('$$\nx\n$$'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect([d.from, d.to]).toEqual([0, 7])
    expect(toHTML(d.widget.render())).toContain('class="katex-display"')
  })

  it('空行をまたぐ $$ は組にせず、対応の取れない $$ が後ろの数式まで飲み込まない', () => {
    // TeX のディスプレイ数式は空行(段落の区切り)を含められない
    const doc = '文中の $$ は数式ではない\n\n# 見出し\n\n$$x$$'
    expect(
      mathBlockSource(makeContext(doc)).map((d) => (d.kind === 'replace' ? [d.from, d.to] : d)),
    ).toEqual([[doc.indexOf('$$x$$'), doc.length]])
    // 引用の中の > だけの行も空行
    expect(mathBlockSource(makeContext('> $$ a\n>\n> b $$'))).toEqual([])
    // 空白だけの行も空行
    expect(mathBlockSource(makeContext('$$ a\n  \nb $$'))).toEqual([])
  })

  it('引用の中のブロック数式は、各行の頭の > を TeX に含めない', () => {
    const tex = (source: string) =>
      mathBlockSource(makeContext(source)).map((d) =>
        d.kind === 'replace' && d.widget instanceof MathWidget ? d.widget.tex : d,
      )
    expect(tex('> $$\n> x^2\n> + 1\n> $$')).toEqual(['x^2\n + 1'])
    expect(tex('> > $$\n> > a\n> > $$')).toEqual(['a'])
    expect(tex('- > $$\n  > a\n  > $$')).toEqual(['a'])
    // 引用の外の数式では、行頭の > も TeX の一部
    expect(tex('$$\na\n> b\n$$')).toEqual(['a\n> b'])
  })

  it('カーソルが範囲に掛かるときと code fence 内では置き換えない', () => {
    expect(mathBlockSource(makeContext('$$\nx\n$$', { cursorLine: 2 }))).toEqual([])
    expect(mathBlockSource(makeContext('```\n$$x$$\n```'))).toEqual([])
  })
})

describe('数式がインラインコードやリンクの URL と重ならない', () => {
  it('インラインコードの中の $$ でブロック数式を作らない', () => {
    expect(mathBlockSource(makeContext('a `$$` b `$$` c'))).toEqual([])
  })

  it('リンクの URL や自動リンクの中の $ を数式にしない', () => {
    expect(mathInlineSource(makeContext('[a](https://x.test/$a$)'))).toEqual([])
    expect(mathInlineSource(makeContext('<https://x.test/$a$>'))).toEqual([])
  })

  it('HTML のコメントやタグ、HTML ブロックの中の $ を数式にしない', () => {
    expect(mathInlineSource(makeContext('a <!-- $x$ --> b'))).toEqual([])
    expect(mathInlineSource(makeContext('<!--\n$x$\n-->'))).toEqual([])
    expect(mathInlineSource(makeContext('<span title="$x$">a</span>'))).toEqual([])
    expect(mathInlineSource(makeContext('<div>\n$x$\n</div>'))).toEqual([])
    expect(mathBlockSource(makeContext('<!--\n$$\nx\n$$\n-->'))).toEqual([])
    expect(mathInlineSource(makeContext('<?php\n$x$\n?>'))).toEqual([])
    expect(mathInlineSource(makeContext('a <?php $x$ ?> b'))).toEqual([])
    expect(mathBlockSource(makeContext('<?php\n$$\nx\n$$\n?>'))).toEqual([])
  })

  it('フロントマターの中の $ を数式にしない', () => {
    expect(mathInlineSource(makeContext('---\nprice: $x$ と $5\n---'))).toEqual([])
    expect(mathBlockSource(makeContext('---\nformula: $$x$$\n---'))).toEqual([])
  })

  it('2 個のバッククォートのインラインコードの中も数式にしない', () => {
    expect(mathInlineSource(makeContext('`` a ` $x$ ``'))).toEqual([])
  })
})
