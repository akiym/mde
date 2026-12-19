import { describe, it, expect } from 'vitest'

import { h, raw, toDOM } from './h.ts'
import { sanitizeSvg, sanitizeSvgString } from './svgSanitize.ts'

function parseSvg(markup: string): Element {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml')
  return doc.documentElement
}

describe('sanitizeSvg', () => {
  it('script要素を取り除く', () => {
    const svg = parseSvg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

    sanitizeSvg(svg)

    expect(svg.querySelector('script')).toBeNull()
  })

  it('foreignObject・iframe・embed・object を取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<foreignObject><b>x</b></foreignObject>' +
        '<iframe src="evil.html"></iframe>' +
        '<embed src="evil.swf"></embed>' +
        '<object data="evil"></object>' +
        '</svg>',
    )

    sanitizeSvg(svg)

    expect(svg.children).toHaveLength(0)
  })

  it('ルート要素のon*属性を取り除く', () => {
    const svg = parseSvg('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>')

    sanitizeSvg(svg)

    expect(svg.hasAttribute('onload')).toBe(false)
  })

  it('大文字を含むon*属性も取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect onClick="alert(1)" /></svg>',
    )

    sanitizeSvg(svg)

    const rect = svg.querySelector('rect')!
    expect(rect.getAttributeNames().some((n) => n.toLowerCase() === 'onclick')).toBe(false)
  })

  it('javascript:のURLを取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<a href="javascript:alert(1)"><text>x</text></a>' +
        '</svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('a')).toBeNull()
    expect(svg.querySelector('text')!.textContent).toBe('x')
  })

  it('vbscript:とdata:textのURLを取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<a href="vbscript:msgbox(1)"></a>' +
        '<image href="data:text/html;base64,PHN2Zz4=" />' +
        '</svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('a')).toBeNull()
    expect(svg.querySelector('image')!.hasAttribute('href')).toBe(false)
  })

  it('制御文字で難読化されたjavascript:を取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="java&#10;script:alert(1)"></a></svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('a')).toBeNull()
  })

  it('安全な属性と要素は残す', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">' +
        '<path d="M0 0L10 10" fill="none" stroke="#333" />' +
        '<text x="1" y="2">label</text>' +
        '</svg>',
    )

    sanitizeSvg(svg)

    expect(svg.getAttribute('viewBox')).toBe('0 0 10 10')
    const path = svg.querySelector('path')!
    expect(path.getAttribute('d')).toBe('M0 0L10 10')
    expect(path.getAttribute('stroke')).toBe('#333')
    expect(svg.querySelector('text')!.textContent).toBe('label')
  })

  it('リンク要素は中身を残して外す（SVG内クリックでの遷移を防ぐ）', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<a href="https://example.com"><text>label</text></a>' +
        '</svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('a')).toBeNull()
    const text = svg.querySelector('text')!
    expect(text.textContent).toBe('label')
    expect(text.parentElement).toBe(svg)
  })

  it('アニメーション要素は属性を書き換えられるので丸ごと取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<use href="#ok"><animate attributeName="href" values="#ok;javascript:alert(1)" /></use>' +
        '<set attributeName="href" to="javascript:alert(1)" />' +
        '<animateTransform attributeName="transform" />' +
        '</svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('animate, set, animateTransform, animateMotion')).toBeNull()
    expect(svg.querySelector('use')).not.toBeNull()
  })

  it('hrefは文書内参照(#)だけを残す', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<use href="#marker" />' +
        '<use xlink:href="https://evil.example/x.svg#p" />' +
        '<image href="data:image/png;base64,AAAA" />' +
        '</svg>',
    )

    sanitizeSvg(svg)

    const uses = svg.querySelectorAll('use')
    expect(uses[0].getAttribute('href')).toBe('#marker')
    expect(uses[1].hasAttribute('xlink:href')).toBe(false)
    expect(svg.querySelector('image')!.hasAttribute('href')).toBe(false)
  })

  it('属性の url() は文書内参照(#)だけを残す', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<rect id="kept" fill="url(#grad)" marker-end="url( \'#arrow\' )" />' +
        '<rect id="external" fill="url(https://evil.example/x)" stroke="url(/wails/runtime?object=0)" />' +
        '<rect id="styled" style="background: url(/wails/runtime?object=0)" />' +
        '<rect id="escaped" style="background: u\\72l(/wails/runtime?object=0)" />' +
        '<rect id="imageset" style="background: image-set(\'/wails/runtime\' 1x)" />' +
        '</svg>',
    )

    sanitizeSvg(svg)

    const kept = svg.querySelector('#kept')!
    expect(kept.getAttribute('fill')).toBe('url(#grad)')
    expect(kept.getAttribute('marker-end')).toBe("url( '#arrow' )")
    const external = svg.querySelector('#external')!
    expect(external.hasAttribute('fill')).toBe(false)
    expect(external.hasAttribute('stroke')).toBe(false)
    for (const id of ['styled', 'escaped', 'imageset']) {
      expect(svg.querySelector(`#${id}`)!.hasAttribute('style')).toBe(false)
    }
  })

  it('知らない要素は中身を残して外す', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><mystery><rect fill="red" /></mystery></svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('mystery')).toBeNull()
    expect(svg.querySelector('rect')!.getAttribute('fill')).toBe('red')
  })

  it('beautiful-mermaidが出力する要素はすべて残す', () => {
    const tags = [
      'g',
      'defs',
      'title',
      'style',
      'rect',
      'circle',
      'ellipse',
      'line',
      'polyline',
      'polygon',
      'path',
      'text',
      'tspan',
      'marker',
    ]
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' + tags.map((t) => `<${t}/>`).join('') + '</svg>',
    )

    sanitizeSvg(svg)

    expect([...svg.children].map((c) => c.localName)).toEqual(tags)
  })

  it('入れ子になった要素のon*属性も取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">' +
        '<g><g><rect onmouseover="alert(1)" fill="red" /></g></g>' +
        '</svg>',
    )

    sanitizeSvg(svg)

    const rect = svg.querySelector('rect')!
    expect(rect.hasAttribute('onmouseover')).toBe(false)
    expect(rect.getAttribute('fill')).toBe('red')
  })

  it('style の @import と外部 url() を取り除き、文書内参照は残す', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><style>' +
        "@import url('https://fonts.googleapis.com/css2?family=Inter&amp;display=swap');\n" +
        '@import "https://evil.example/a.css";\n' +
        "@font-face { font-family: X; src: url('https://evil.example/x.woff2'); }\n" +
        "text { font-family: 'Inter', system-ui, sans-serif; }\n" +
        'rect { fill: url(#grad); }' +
        '</style></svg>',
    )

    sanitizeSvg(svg)

    const css = svg.querySelector('style')!.textContent!
    expect(css).not.toContain('@import')
    expect(css).not.toContain('https://')
    expect(css).toContain("text { font-family: 'Inter', system-ui, sans-serif; }")
    expect(css).toContain('fill: url(#grad)')
  })

  it('入れ子になったscript要素も取り除く', () => {
    const svg = parseSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><g><script>alert(1)</script></g></svg>',
    )

    sanitizeSvg(svg)

    expect(svg.querySelector('script')).toBeNull()
    expect(svg.querySelector('g')).not.toBeNull()
  })
})

describe('sanitizeSvgString', () => {
  it('script と on* 属性を落とした文字列を返す', () => {
    const out = sanitizeSvgString(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script><rect onclick="x"/></svg>',
    )
    expect(out).not.toContain('<script')
    expect(out).not.toContain('onclick')
    expect(out).toContain('<rect')
  })

  it('SVG でなければ null', () => {
    expect(sanitizeSvgString('<div/>')).toBeNull()
  })

  it('パースできなければ null', () => {
    expect(sanitizeSvgString('<svg')).toBeNull()
  })
})

describe('HTML として読み直したときの名前空間の取り違え', () => {
  // title / desc は HTML の統合点なので、中の要素は HTML の要素として読み直される
  const hostile =
    '<svg xmlns="http://www.w3.org/2000/svg"><title><style>a</style>' +
    '<image srcset="https://evil.example/beacon" href="#x"/></title>' +
    '<desc>d<image srcset="https://evil.example/d"/></desc></svg>'

  it('title と desc は文字だけにし、srcset を落とす', () => {
    const result = sanitizeSvgString(hostile)!
    expect(result).not.toContain('srcset')
    expect(result).not.toContain('<image')
    expect(result).not.toContain('<style')
  })

  it('toDOM で HTML として読んでも img も srcset も出てこない', () => {
    const el = toDOM(h('div', {}, raw(sanitizeSvgString(hostile)!)))
    expect(el.querySelector('img, image, [srcset]')).toBeNull()
    const title = el.querySelector('title')!
    expect(title.children).toHaveLength(0)
    expect(title.textContent).toBe('a')
    expect(el.querySelector('desc')!.children).toHaveLength(0)
  })

  it('innerHTML で読んでも img も srcset も出てこない', () => {
    const el = document.createElement('div')
    el.innerHTML = sanitizeSvgString(hostile)!
    expect(el.querySelector('img, image, [srcset]')).toBeNull()
  })

  it('srcset は # で始まっていても落とす', () => {
    const svg = parseSvg('<svg xmlns="http://www.w3.org/2000/svg"><image srcset="#a" /></svg>')
    sanitizeSvg(svg)
    expect(svg.querySelector('image')!.hasAttribute('srcset')).toBe(false)
  })
})
