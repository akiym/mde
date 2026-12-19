import { describe, expect, it } from 'vitest'

import { blockquoteSource } from './blockquote.ts'
import { makeContext } from './test/context.ts'

/** 引用の罫線に置き換える範囲(replace は [from, to]、widget は [pos, pos]) */
const borders = (source: string) =>
  blockquoteSource(makeContext(source))
    .filter((d) => d.kind !== 'line')
    .map((d) => (d.kind === 'replace' ? [d.from, d.to] : d.kind === 'widget' ? [d.pos, d.pos] : d))

/** 行ごとのぶら下げインデント(折り返した行が罫線の内側から始まるための幅) */
const indents = (source: string, cursorLine?: number) =>
  blockquoteSource(makeContext(source, { cursorLine }))
    .filter((d) => d.kind === 'line')
    .map((d) => [d.line, d.class, d.attrs?.style])

/** 罫線の widget の key(罫線の本数が付く) */
const widgetKeys = (source: string) =>
  blockquoteSource(makeContext(source)).flatMap((d) =>
    d.kind === 'replace' || d.kind === 'widget' ? [d.widget!.key] : [],
  )

describe('blockquoteSource', () => {
  it('setext 見出しの下線の行でも > を罫線に置き換える', () => {
    expect(borders('> a\n> ---')).toEqual([
      [0, 2],
      [4, 6],
    ])
  })

  describe('> の無い継続行は、続いている引用の深さの分だけ罫線を並べる', () => {
    it('入れ子の引用の継続行には 2 本', () => {
      expect(borders('> > a\nb')).toEqual([
        [0, 2],
        [2, 4],
        [6, 6],
      ])
      expect(widgetKeys('> > a\nb')).toEqual([
        'blockquote-border:1',
        'blockquote-border:1',
        'blockquote-border:2',
      ])
      expect(indents('> > a\nb')).toEqual([
        [1, 'cm-blockquote-line', '--mde-quote-indent: 4ch'],
        [2, 'cm-blockquote-line', '--mde-quote-indent: 4ch'],
      ])
    })

    it('外側の > だけがある行(> > a の次の > b)は、最後の印に内側の分を足す', () => {
      expect(widgetKeys('> > a\n> b')).toEqual([
        'blockquote-border:1',
        'blockquote-border:1',
        'blockquote-border:2',
      ])
      expect(indents('> > a\n> b')).toEqual([
        [1, 'cm-blockquote-line', '--mde-quote-indent: 4ch'],
        [2, 'cm-blockquote-line', '--mde-quote-indent: 4ch'],
      ])
    })
  })

  describe('折り返した行が罫線の内側から始まるように、罫線の幅だけ行をぶら下げインデントにする', () => {
    it('引用の深さ × 罫線の 2ch', () => {
      expect(indents('> a')).toEqual([[1, 'cm-blockquote-line', '--mde-quote-indent: 2ch']])
      expect(indents('> > a')).toEqual([[1, 'cm-blockquote-line', '--mde-quote-indent: 4ch']])
    })

    it('> の無い継続行は、その行に置く罫線の幅になる', () => {
      expect(indents('> a\nb')).toEqual([
        [1, 'cm-blockquote-line', '--mde-quote-indent: 2ch'],
        [2, 'cm-blockquote-line', '--mde-quote-indent: 2ch'],
      ])
    })

    it('引用の前の字下げやリスト記号の幅を足す', () => {
      expect(indents('- > a')).toEqual([[1, 'cm-blockquote-line', '--mde-quote-indent: 4ch']])
      expect(indents('>  > a')).toEqual([[1, 'cm-blockquote-line', '--mde-quote-indent: 5ch']])
    })

    it('タブは tab-size 4 の桁に揃えた幅で数える', () => {
      expect(indents('-\t> a')).toEqual([[1, 'cm-blockquote-line', '--mde-quote-indent: 6ch']])
    })

    it('カーソルのある引用は > を生のまま見せるので、文字のままの幅でぶら下げる', () => {
      expect(indents('> a\n>b', 1)).toEqual([
        [1, 'cm-blockquote-line', '--mde-quote-indent: 2ch'],
        [2, 'cm-blockquote-line', '--mde-quote-indent: 1ch'],
      ])
    })

    it('生のまま見せる引用の > の無い継続行には付けない(先頭の空白は indentSource が見る)', () => {
      expect(indents('> a\n  b', 1)).toEqual([[1, 'cm-blockquote-line', '--mde-quote-indent: 2ch']])
    })
  })
})
