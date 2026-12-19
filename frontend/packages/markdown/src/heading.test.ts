import { describe, expect, it } from 'vitest'

import { headingSource } from './heading.ts'
import { makeContext } from './test/context.ts'

describe('headingSource', () => {
  it('見出しの行クラスと、# と後続の空白を隠す replace を返す', () => {
    expect(headingSource(makeContext('## A'))).toEqual([
      { kind: 'line', line: 1, class: 'cm-heading-2' },
      { kind: 'replace', from: 0, to: 3 },
    ])
  })

  it('# の後がタブでも、空白と同じく隠す', () => {
    expect(headingSource(makeContext('#\tA'))).toEqual([
      { kind: 'line', line: 1, class: 'cm-heading-1' },
      { kind: 'replace', from: 0, to: 2 },
    ])
  })

  it('setext 見出しの本文の行に ATX と同じ行クラスを付け、下線行は行クラスを付けて隠す', () => {
    expect(headingSource(makeContext('A\n==='))).toEqual([
      { kind: 'line', line: 1, class: 'cm-heading-1' },
      { kind: 'line', line: 2, class: 'cm-setext-underline' },
      { kind: 'replace', from: 2, to: 5 },
    ])
  })

  it('複数行の setext 見出しは本文のすべての行に行クラスを付ける', () => {
    expect(headingSource(makeContext('A\nB\n---'))).toEqual([
      { kind: 'line', line: 1, class: 'cm-heading-2' },
      { kind: 'line', line: 2, class: 'cm-heading-2' },
      { kind: 'line', line: 3, class: 'cm-setext-underline' },
      { kind: 'replace', from: 4, to: 7 },
    ])
  })

  it('カーソル行の setext の下線は隠さないが、下線行の行クラスは残す', () => {
    expect(headingSource(makeContext('A\n---', { cursorLine: 2 }))).toEqual([
      { kind: 'line', line: 1, class: 'cm-heading-2' },
      { kind: 'line', line: 2, class: 'cm-setext-underline' },
    ])
  })

  it('カーソルが setext 見出しの本文にあれば本文の行クラスは付けない', () => {
    expect(headingSource(makeContext('A\n===', { cursorLine: 1 }))).toEqual([
      { kind: 'line', line: 2, class: 'cm-setext-underline' },
      { kind: 'replace', from: 2, to: 5 },
    ])
  })

  it('カーソル行の見出しは装飾しない', () => {
    expect(headingSource(makeContext('# A\n# B', { cursorLine: 1 }))).toEqual([
      { kind: 'line', line: 2, class: 'cm-heading-1' },
      { kind: 'replace', from: 4, to: 6 },
    ])
  })

  describe('リスト項目の見出し', () => {
    it('記号と同じ行の見出しには、罫線の行クラスの代わりにリスト用の行クラスを付ける', () => {
      expect(headingSource(makeContext('- # A\n  - ## B\n1. ### C\n- #### D'))).toEqual([
        { kind: 'line', line: 1, class: 'cm-list-heading cm-list-heading-1' },
        { kind: 'replace', from: 2, to: 4 },
        { kind: 'line', line: 2, class: 'cm-list-heading cm-list-heading-2' },
        { kind: 'replace', from: 10, to: 13 },
        { kind: 'line', line: 3, class: 'cm-list-heading cm-list-heading-3' },
        { kind: 'replace', from: 18, to: 22 },
        { kind: 'line', line: 4, class: 'cm-list-heading cm-list-heading-4' },
        { kind: 'replace', from: 26, to: 31 },
      ])
    })

    it('カーソル行でも行クラスは残す（文字の大きさが変わって行の高さが動かないように）', () => {
      expect(headingSource(makeContext('- # A', { cursorLine: 1 }))).toEqual([
        { kind: 'line', line: 1, class: 'cm-list-heading cm-list-heading-1' },
      ])
    })

    it('引用の中のリストでも同じ', () => {
      expect(headingSource(makeContext('> - # A'))).toEqual([
        { kind: 'line', line: 1, class: 'cm-list-heading cm-list-heading-1' },
        { kind: 'replace', from: 4, to: 6 },
      ])
    })

    it('項目の 2 行目以降の見出しは記号が無いので、リストの外と同じ行クラスにする', () => {
      expect(headingSource(makeContext('- a\n\n  # B'))).toEqual([
        { kind: 'line', line: 3, class: 'cm-heading-1' },
        { kind: 'replace', from: 7, to: 9 },
      ])
    })

    it('リスト項目の中の引用の見出しは、リストの外と同じ行クラスにする', () => {
      expect(headingSource(makeContext('- > # A'))).toEqual([
        { kind: 'line', line: 1, class: 'cm-heading-1' },
        { kind: 'replace', from: 4, to: 6 },
      ])
    })

    it('setext 見出しはリストの中でも同じ行クラスにする', () => {
      expect(headingSource(makeContext('- A\n  ---'))).toEqual([
        { kind: 'line', line: 1, class: 'cm-heading-2' },
        { kind: 'line', line: 2, class: 'cm-setext-underline' },
        { kind: 'replace', from: 6, to: 9 },
      ])
    })
  })
})
