import { describe, expect, it } from 'vitest'

import { makeContext } from './test/context.ts'
import { whitespaceSource } from './whitespace.ts'

const classes = (source: string) =>
  whitespaceSource(makeContext(source)).flatMap((d) =>
    d.kind === 'mark' && d.class !== 'cm-whitespace-run' ? [d.class] : [],
  )

/** 行末の空白の並びを 1 つにまとめる mark の範囲 */
const runs = (source: string) =>
  whitespaceSource(makeContext(source)).flatMap((d) =>
    d.kind === 'mark' && d.class === 'cm-whitespace-run' ? [[d.from, d.to]] : [],
  )

describe('whitespaceSource', () => {
  it('行末の 2 個以上のスペースは改行、1 個は行末スペース', () => {
    expect(classes('a  \nb ')).toEqual([
      'cm-whitespace-markdown-break',
      'cm-whitespace-markdown-break',
      'cm-whitespace-trailing',
    ])
  })

  it('コードブロックの中は改行にならないので、行末スペースとして示す', () => {
    expect(classes('```\na  \n```\n\n    b  ')).toEqual(Array(4).fill('cm-whitespace-trailing'))
  })

  it('行末の空白の並びは折り返しで割れないように 1 つの mark で包む', () => {
    expect(runs('a  \nb \nc')).toEqual([
      [1, 3],
      [5, 6],
    ])
  })

  it('コードブロックの中のタブも示す', () => {
    expect(classes('```\n\ta\n```')).toEqual(['cm-whitespace-tab'])
  })
})
