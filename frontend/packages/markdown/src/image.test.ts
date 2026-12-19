import { describe, expect, it } from 'vitest'

import { toDOM, toHTML } from './h.ts'
import { ImageWidget, imageSource } from './image.ts'
import { makeContext } from './test/context.ts'

describe('imageSource', () => {
  it('![alt](url) をアイコンと alt のチップにし、href は解決済みの URL', () => {
    const ctx = makeContext('![pic](img/a.png)', { basePath: '/docs/readme.md' })
    ctx.imageUrl = (p) => `local://${p}`
    const d = imageSource(ctx)[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    const html = toHTML(d.widget.render())
    expect(html).toMatch(
      /^<a class="cm-markdown-image" href="local:\/\/\/docs\/img\/a.png" title="img\/a.png">/,
    )
    expect(html).toContain('<span class="cm-markdown-image-text">pic</span>')
  })

  it('alt が空なら image と表示する', () => {
    const d = imageSource(makeContext('![](https://x.test/a.png)'))[0]!
    if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
    expect(toHTML(d.widget.render())).toContain('>image</span>')
  })

  describe('文書が決めるスキームの付いた URL には href を付けない', () => {
    const chip = (doc: string) => {
      const d = imageSource(makeContext(doc))[0]!
      if (d.kind !== 'replace' || !d.widget) throw new Error('replace widget を期待')
      return toDOM(d.widget.render())
    }

    it.each([
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,x',
      'javascript:alert%281%29',
      '\u0001javascript:alert(1)',
      // パスに解決するときに %エンコードをデコードするので、エンコードしたスキームも弾く
      'javascript%3Aalert(1)',
      '%6Aavascript:alert(1)',
      'data%3Atext/html,x',
    ])('%s', (url) => {
      const el = chip(`![x](${url})`)
      expect(el.hasAttribute('href')).toBe(false)
      expect(el.className).toBe('cm-markdown-image')
      expect(el.getAttribute('title')).toBe(url)
      expect(el.querySelector('.cm-markdown-image-text')!.textContent).toBe('x')
    })

    it('タブで分断した java\\tscript: も弾く(本文の URL は空白を通さないので widget を直接作る)', () => {
      const url = 'java\tscript:alert(1)'
      expect(toDOM(new ImageWidget('x', url, url).render()).hasAttribute('href')).toBe(false)
    })

    it.each(['img/a.png', 'https://x.test/a.png'])('%s には href を付ける', (url) => {
      expect(chip(`![x](${url})`).getAttribute('href')).toBe(url)
    })
  })
})

describe('imageSource がパーサと同じ範囲だけを画像にする', () => {
  const count = (source: string) => imageSource(makeContext(source)).length

  it('インラインコードの中とエスケープした ! は画像にしない', () => {
    expect(count('`![a](x.png)`')).toBe(0)
    expect(count('\\![a](x.png)')).toBe(0)
  })

  it('alt の中の [] や URL の中の () も含める', () => {
    const d = imageSource(makeContext('![a [b]](x_(1).png)'))[0]
    if (d?.kind !== 'replace' || !(d.widget instanceof ImageWidget)) throw new Error('image を期待')
    expect([d.widget.alt, d.widget.url]).toEqual(['a [b]', 'x_(1).png'])
  })
})

describe('画像のパスの書き方を解いてから解決する', () => {
  const image = (doc: string) => {
    const ctx = makeContext(doc, { basePath: '/docs/readme.md' })
    const d = imageSource(ctx)[0]
    if (d?.kind !== 'replace' || !(d.widget instanceof ImageWidget)) throw new Error('image を期待')
    return { url: d.widget.url, resolved: d.widget.resolvedUrl }
  }

  it('<> で囲んだパスは <> を外す（空白を含むパスの書き方）', () => {
    expect(image('![a](<my image.png>)')).toEqual({
      url: 'my image.png',
      resolved: '/docs/my image.png',
    })
  })

  it('%エンコードしたパスはデコードしてファイルのパスにする', () => {
    expect(image('![a](my%20image.png)').resolved).toBe('/docs/my image.png')
    expect(image('![a](/abs/%E7%94%BB%E5%83%8F.png)').resolved).toBe('/abs/画像.png')
    // デコードできない % はそのまま
    expect(image('![a](100%.png)').resolved).toBe('/docs/100%.png')
  })

  it('バックスラッシュのエスケープを外す', () => {
    expect(image('![a](a\\_b.png)')).toEqual({ url: 'a_b.png', resolved: '/docs/a_b.png' })
  })

  it('スキームが大文字の http(s) の画像も URL のまま使う', () => {
    expect(image('![a](HTTPS://x.test/a.png)')).toEqual({
      url: 'HTTPS://x.test/a.png',
      resolved: 'HTTPS://x.test/a.png',
    })
  })
})
