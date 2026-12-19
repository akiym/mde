import { describe, expect, it } from 'vitest'

import { toHTML } from './h.ts'
import { LinkWidget, linkSource } from './link.ts'
import { preloadCodeLanguages } from './parser.ts'
import { makeContext } from './test/context.ts'

describe('linkSource', () => {
  it('[text](https://…) をリンクの widget にする', () => {
    const decos = linkSource()(makeContext('a [t](https://x.test/) b'))
    expect(decos).toHaveLength(1)
    const d = decos[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect([d.from, d.to]).toEqual([2, 22])
    expect(toHTML(d.widget.render())).toBe(
      '<a class="cm-markdown-link" href="https://x.test/" title="https://x.test/">t</a>',
    )
  })

  it('リンクのテキストの強調やコードを描き、記号は出さない', () => {
    const d = linkSource()(makeContext('[**太字** と `code` ==印==](https://x.test/)'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    const html = toHTML(d.widget.render())
    expect(html).toMatch(/^<a class="cm-markdown-link" href="https:\/\/x.test\/"/)
    expect(html).toContain('<span class="mde-tok-strong">太字</span>')
    expect(html).toContain(
      '<span class="cm-inline-code"><span class="mde-tok-monospace">code</span></span>',
    )
    expect(html).toContain('<span class="mde-tok-highlight">印</span>')
    expect(html).not.toMatch(/\*|`|==/)
  })

  it('target を付けると rel も付く', () => {
    const d = linkSource({ target: '_blank' })(makeContext('[t](https://x.test/)'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(toHTML(d.widget.render())).toContain(' target="_blank" rel="noreferrer"')
  })
})

describe('linkSource がパーサと同じ範囲だけをリンクにする', () => {
  const ranges = (source: string) =>
    linkSource()(makeContext(source)).map((d) => (d.kind === 'replace' ? [d.from, d.to] : null))
  const urlOf = (source: string) => {
    const d = linkSource()(makeContext(source))[0]
    return d?.kind === 'replace' && d.widget instanceof LinkWidget
      ? [d.widget.text, d.widget.url]
      : null
  }

  it('インラインコードの中とエスケープした [ はリンクにしない', () => {
    expect(ranges('`[a](https://x.test/)`')).toEqual([])
    expect(ranges('``[a](https://x.test/)``')).toEqual([])
    expect(ranges('\\[a](https://x.test/)')).toEqual([])
  })

  it('URL の中の対応する () も含める', () => {
    expect(urlOf('[a](https://x.test/a_(b))')).toEqual(['a', 'https://x.test/a_(b)'])
  })

  it('<> で囲んだ URL とバックスラッシュのエスケープを解く', () => {
    expect(urlOf('[a](<https://x.test/a b>)')).toEqual(['a', 'https://x.test/a b'])
    expect(urlOf('[a](https://x.test/a\\_b)')).toEqual(['a', 'https://x.test/a_b'])
  })

  it('タイトル付きでも URL だけを取り出す', () => {
    expect(urlOf("[a](https://x.test/ 'title')")).toEqual(['a', 'https://x.test/'])
  })

  it('画像を含むリンクと行をまたぐリンクは置き換えない', () => {
    expect(ranges('[![a](x.png)](https://x.test/)')).toEqual([])
    expect(ranges('[a\nb](https://x.test/)')).toEqual([])
  })

  it('言語を読み込んだコードフェンスの中の Markdown のリンクは描かない', async () => {
    const source = '```markdown\n[l](https://x.test)\n```'
    await preloadCodeLanguages(source)
    expect(linkSource()(makeContext(source))).toEqual([])
  })
})
