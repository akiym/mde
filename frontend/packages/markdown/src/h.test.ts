import { describe, expect, it } from 'vitest'

import { h, raw, toDOM, toHTML } from './h.ts'

describe('toHTML', () => {
  it('要素と属性と子を直列化する', () => {
    expect(toHTML(h('a', { class: 'x', href: '/p?a=1&b=2' }, 'text'))).toBe(
      '<a class="x" href="/p?a=1&amp;b=2">text</a>',
    )
  })

  it('テキストをエスケープする', () => {
    expect(toHTML(h('span', {}, '<b>&"\''))).toBe('<span>&lt;b&gt;&amp;"\'</span>')
  })

  it('属性の " と < > & をエスケープする', () => {
    expect(toHTML(h('span', { title: 'a"b<c>&' }))).toBe(
      '<span title="a&quot;b&lt;c&gt;&amp;"></span>',
    )
  })

  it('true の属性は空文字の属性、false と undefined の属性は出さない', () => {
    expect(
      toHTML(h('input', { type: 'checkbox', checked: true, disabled: false, id: undefined })),
    ).toBe('<input type="checkbox" checked="">')
  })

  it('void 要素は閉じタグを出さない', () => {
    expect(toHTML(h('img', { class: 'cm-widgetBuffer' }))).toBe('<img class="cm-widgetBuffer">')
    expect(toHTML(h('br'))).toBe('<br>')
  })

  it('raw はそのまま出す', () => {
    expect(toHTML(h('span', {}, raw('<svg></svg>')))).toBe('<span><svg></svg></span>')
  })

  it('数値の属性は文字列にする', () => {
    expect(toHTML(h('td', { colspan: 2 }))).toBe('<td colspan="2"></td>')
  })
})

describe('toDOM', () => {
  it('toHTML と同じ markup の DOM を作る', () => {
    const node = h(
      'span',
      { class: 'cm-math-inline', title: 'a"b' },
      'x < y ',
      h('input', { type: 'checkbox', checked: true }),
      raw('<svg viewBox="0 0 1 1"><rect></rect></svg>'),
    )
    expect(toDOM(node).outerHTML).toBe(toHTML(node))
  })

  it('raw の SVG は SVG 名前空間の要素になる', () => {
    const dom = toDOM(h('span', {}, raw('<svg><rect/></svg>')))
    expect(dom.firstElementChild?.namespaceURI).toBe('http://www.w3.org/2000/svg')
  })
})
