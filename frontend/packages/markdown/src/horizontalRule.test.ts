import { describe, expect, it } from 'vitest'

import { toHTML } from './h.ts'
import { horizontalRuleSource } from './horizontalRule.ts'
import { makeContext } from './test/context.ts'

const widgets = (source: string, cursorLine?: number) =>
  horizontalRuleSource(makeContext(source, { cursorLine })).map((d) =>
    d.kind === 'replace' && d.widget ? [d.from, d.to, toHTML(d.widget.render())] : d,
  )

describe('horizontalRuleSource', () => {
  it('水平線の行を widget に置き換える', () => {
    expect(widgets('a\n\n---')).toEqual([[3, 6, '<hr class="cm-horizontal-rule">']])
  })

  it('引用の中の水平線は、行を置き換える widget の中に引用の深さだけ罫線を並べる', () => {
    // 行ごと置き換えるので、そのままでは引用の > の罫線がこの行だけ途切れる
    const border = '<span class="cm-blockquote-border"></span>'
    expect(widgets('> a\n>\n> ---')).toEqual([
      [
        6,
        11,
        `<span class="cm-horizontal-rule-quoted">${border}<hr class="cm-horizontal-rule"></span>`,
      ],
    ])
    expect(widgets('> > ***')).toEqual([
      [
        0,
        7,
        `<span class="cm-horizontal-rule-quoted">${border}${border}<hr class="cm-horizontal-rule"></span>`,
      ],
    ])
  })

  it('引用の前の字下げは widget の中に同じ文字で入れ、ほかの行の罫線と桁を揃える', () => {
    // リスト項目の中の引用。ほかの行は字下げの後ろの > が罫線になる
    const border = '<span class="cm-blockquote-border"></span>'
    expect(widgets('- > a\n  > ***\n  > b')).toEqual([
      [
        6,
        13,
        `<span class="cm-horizontal-rule-quoted"><span class="cm-horizontal-rule-indent">  </span>${border}<hr class="cm-horizontal-rule"></span>`,
      ],
    ])
  })

  it('カーソルのある引用の中の水平線は、引用のほかの行と同じく生のまま残す', () => {
    expect(widgets('> a\n>\n> ---\n> b', 1)).toEqual([])
    // 別の引用にカーソルがあれば描く
    expect(widgets('> a\n\n> ---', 1)).toHaveLength(1)
  })
})
