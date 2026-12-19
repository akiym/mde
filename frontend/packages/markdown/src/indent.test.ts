import { describe, expect, it } from 'vitest'

import { indentSource } from './indent.ts'
import { makeContext } from './test/context.ts'

const indents = (source: string) =>
  indentSource(makeContext(source)).map((d) => (d.kind === 'line' ? [d.line, d.attrs?.style] : d))

describe('indentSource', () => {
  it('先頭の空白の幅だけ行をぶら下げインデントにする', () => {
    expect(indents('a\n  b\n- c\n   d')).toEqual([
      [2, '--mde-indent: 2ch'],
      [4, '--mde-indent: 3ch'],
    ])
  })

  it('タブは tab-size 4 の桁に揃える', () => {
    expect(indents('\ta\n \tb')).toEqual([
      [1, '--mde-indent: 4ch'],
      [2, '--mde-indent: 4ch'],
    ])
  })

  it('空白だけの行には付けない', () => {
    expect(indents('   \n\t')).toEqual([])
  })

  it('コードブロックの中の行にも付ける', () => {
    expect(indents('```\n  a\n```\n\n    b')).toEqual([
      [2, '--mde-indent: 2ch'],
      [5, '--mde-indent: 4ch'],
    ])
  })
})
