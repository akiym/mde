import { describe, expect, it } from 'vitest'

import { highlightSource } from './highlight.ts'
import { makeContext } from './test/context.ts'

describe('highlightSource', () => {
  it('見出しと記法と強調に固定のクラスを付ける', () => {
    const decos = highlightSource(makeContext('# A **b**'))
    expect(decos).toEqual([
      { kind: 'mark', from: 0, to: 1, class: 'mde-tok-heading1 mde-tok-meta' },
      { kind: 'mark', from: 1, to: 4, class: 'mde-tok-heading1' },
      { kind: 'mark', from: 4, to: 6, class: 'mde-tok-heading1 mde-tok-strong mde-tok-meta' },
      { kind: 'mark', from: 6, to: 7, class: 'mde-tok-heading1 mde-tok-strong' },
      { kind: 'mark', from: 7, to: 9, class: 'mde-tok-heading1 mde-tok-strong mde-tok-meta' },
    ])
  })

  it('Highlight に専用のクラスを付ける', () => {
    expect(highlightSource(makeContext('==a=='))).toEqual([
      { kind: 'mark', from: 0, to: 2, class: 'mde-tok-highlight mde-tok-highlight-mark' },
      { kind: 'mark', from: 2, to: 3, class: 'mde-tok-highlight' },
      { kind: 'mark', from: 3, to: 5, class: 'mde-tok-highlight mde-tok-highlight-mark' },
    ])
  })

  it('Highlight の中の強調やコードにも Highlight のクラスを付け、背景を途切れさせない', () => {
    const doc = '==a **b** `c` d=='
    const decos = highlightSource(makeContext(doc))
    // 中身の文字はすべて mde-tok-highlight を持つ mark に覆われる
    for (const ch of ['a', 'b', 'c', 'd']) {
      const pos = doc.indexOf(ch)
      const covering = decos.filter((d) => d.kind === 'mark' && d.from <= pos && pos < d.to)
      expect(covering.map((d) => (d.kind === 'mark' ? d.class : ''))).toContainEqual(
        expect.stringContaining('mde-tok-highlight'),
      )
    }
  })
})
