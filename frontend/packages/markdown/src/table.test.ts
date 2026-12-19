import { describe, expect, it } from 'vitest'

import { toHTML } from './h.ts'
import { renderCell, tableSource } from './table.ts'
import { parseTableCells } from './tableSyntax.ts'
import { makeContext } from './test/context.ts'

describe('tableSource', () => {
  it('表を <table> の widget にする', () => {
    const d = tableSource(makeContext('| a | b |\n|:--|--:|\n| 1 | 2 |'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(toHTML(d.widget.render())).toBe(
      '<span class="cm-table-block" style="--mde-table-lines: 3;"><table><tbody>' +
        '<tr><th style="text-align: left;">a</th><th style="text-align: right;">b</th></tr>' +
        '<tr><td style="text-align: left;">1</td><td style="text-align: right;">2</td></tr></tbody></table></span>',
    )
  })

  it('行が無ければヘッダ行だけになり、足りないセルは空で埋める', () => {
    const head = tableSource(makeContext('| a |\n|---|'))[0]!
    if (head.kind !== 'replace' || !head.widget) throw new Error('replace widget を期待')
    expect(toHTML(head.widget.render())).toBe(
      '<span class="cm-table-block" style="--mde-table-lines: 2;"><table><tbody><tr><th style="text-align: left;">a</th></tr></tbody></table></span>',
    )
    const short = tableSource(makeContext('| a | b |\n|---|---|\n| 1 |'))[0]!
    if (short.kind !== 'replace' || !short.widget) throw new Error('replace widget を期待')
    expect(toHTML(short.widget.render())).toContain('<td style="text-align: left;"></td>')
  })

  it('セルの中をインライン Markdown として描く', () => {
    const d = tableSource(makeContext('| **a** | `c` |\n|---|---|\n| [l](https://x) | ~~s~~ |'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    const html = toHTML(d.widget.render())
    expect(html).toContain('<th style="text-align: left;">')
    expect(html).toContain('<span class="mde-tok-strong">a</span>')
    expect(html).not.toContain('**')
    expect(html).toContain('<span class="cm-inline-code">')
    expect(html).toContain('<a class="cm-markdown-link" href="https://x" title="https://x">l</a>')
    expect(html).toContain('<span class="mde-tok-strikethrough">s</span>')
  })

  it('\\| はセル区切りではなく | として描く', () => {
    expect(parseTableCells('| a \\| b | c |')).toEqual(['a | b', 'c'])
    const d = tableSource(makeContext('| a \\| b |\n|---|'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(toHTML(d.widget.render())).toContain('<th style="text-align: left;">a | b</th>')
  })

  it('セルはインラインとして読み、行頭の # や - をブロックの記法にしない', () => {
    // GFM はセルをインラインだけで解析する。番号の列の # や、空欄を表す - はよく書かれる
    const options = { dark: false, basePath: null, imageUrl: (p: string) => p }
    for (const text of ['#', '# a', '-', '- a', '1.', '> a', '---', '***', '```']) {
      expect(renderCell(text, options)).toEqual([text])
    }
  })

  it('見出し行と区切り行の列数が違えば表にしない（GFM と同じ）', () => {
    expect(tableSource(makeContext('| a | b |\n|---|'))).toEqual([])
    expect(tableSource(makeContext('| a |\n|---|---|\n| 1 | 2 |'))).toEqual([])
    // データ行の列数は違ってよい(足りなければ空、余れば捨てる)
    expect(tableSource(makeContext('| a | b |\n|---|---|\n| 1 | 2 | 3 |'))).toHaveLength(1)
  })

  it('リスト項目の中の字下げした表は、字下げを widget の中に入れて項目の本文と桁を揃える', () => {
    const doc = '- item\n  | a | b |\n  |---|---|\n  | 1 | 2 |'
    const d = tableSource(makeContext(doc))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect([d.from, d.to]).toEqual([7, doc.length])
    expect(toHTML(d.widget.render())).toMatch(
      /^<span class="cm-table-block" style="--mde-table-lines: 3;"><span class="cm-table-indent">  <\/span><table>/,
    )
  })

  it('リスト項目の 1 行目から始まる表は、記号の後ろから表にする', () => {
    const doc = '- | a | b |\n  |---|---|\n  | 1 | 2 |'
    const d = tableSource(makeContext(doc))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect([d.from, d.to]).toEqual([2, doc.length])
    const html = toHTML(d.widget.render())
    expect(html).not.toContain('cm-table-indent')
    expect(html).toContain(
      '<th style="text-align: left;">a</th><th style="text-align: left;">b</th>',
    )
    expect(tableSource(makeContext('1. | a |\n   |---|'))).toHaveLength(1)
    // リスト項目でない行(段落を割り込めない「2.」の段落の継続行)は表にしない
    expect(tableSource(makeContext('para\n2. | a |\n   |---|'))).toHaveLength(0)
  })

  it('空のセルは空のまま', () => {
    const d = tableSource(makeContext('| a |  |\n|---|---|'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(toHTML(d.widget.render())).toContain('<th style="text-align: left;"></th>')
  })

  it('HTML のコメントやブロックの中の表は描かない（GFM でも表にならない）', () => {
    expect(tableSource(makeContext('<!--\n| a | b |\n|---|---|\n-->'))).toEqual([])
    expect(tableSource(makeContext('<div>\n| a | b |\n|---|---|\n</div>'))).toEqual([])
    expect(tableSource(makeContext('<?php\n| a | b |\n|---|---|\n?>'))).toEqual([])
    // 空行で HTML ブロックが終われば表になる
    expect(tableSource(makeContext('<div>\n\n| a | b |\n|---|---|\n\n</div>'))).toHaveLength(1)
  })

  it('表の直後にコードフェンスや HTML ブロックが続いても、表はそこまでで描く', () => {
    const ranges = (source: string) =>
      tableSource(makeContext(source)).map((d) => (d.kind === 'replace' ? [d.from, d.to] : d))
    expect(ranges('| a | b |\n|---|---|\n```\ncode\n```')).toEqual([[0, 19]])
    expect(ranges('| a | b |\n|---|---|\n<div>x</div>')).toEqual([[0, 19]])
  })

  it('カーソルが表に掛かるときと code fence 内では置き換えない', () => {
    expect(tableSource(makeContext('| a |\n|---|', { cursorLine: 1 }))).toEqual([])
    expect(tableSource(makeContext('```\n| a |\n|---|\n```'))).toEqual([])
  })

  it('全角空白で始まる | の行は表の行にしない（パーサの段落の判定と同じ）', () => {
    expect(tableSource(makeContext('\u3000| a | b |\n|---|---|'))).toEqual([])
    expect(tableSource(makeContext('| a | b |\n\u3000|---|---|'))).toEqual([])
    const ranges = tableSource(makeContext('| a | b |\n|---|---|\n\u3000| c | d |')).map((d) =>
      d.kind === 'replace' ? [d.from, d.to] : d,
    )
    expect(ranges).toEqual([[0, 19]])
  })
})
